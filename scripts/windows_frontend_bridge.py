import json
import mimetypes
import os
import pathlib
import shlex
import subprocess
import tempfile
import threading
import time
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


WINDOWS_HOST = "0.0.0.0"
WINDOWS_PORT = 5173
WSL_DIST = pathlib.Path(r"\\wsl.localhost\Ubuntu\home\luolb\.openclaw\workspace\xiaoxiong-system\frontend\dist")
WSL_BACKEND_BASE = "http://127.0.0.1:3000"
WSL_BACKEND_DIR = "/home/luolb/.openclaw/workspace/xiaoxiong-system/backend"
WSL_BACKEND_LOG = "/tmp/xiaoxiong-backend.log"
WINDOWS_START_BACKEND_SCRIPT = pathlib.Path(r"\\wsl.localhost\Ubuntu\home\luolb\.openclaw\workspace\xiaoxiong-system\scripts\windows_start_backend.ps1")
BRIDGE_DEBUG_LOG = pathlib.Path(r"D:\codex\tmp\xiaoxiong-bridge.log")
BACKEND_START_LOCK = threading.Lock()
LAST_BACKEND_SPAWN_TS = 0.0
BACKEND_SPAWN_COOLDOWN = 5.0


def to_wsl_path(windows_path: str) -> str:
    drive, rest = os.path.splitdrive(windows_path)
    drive_letter = drive.rstrip(":").lower()
    rest = rest.replace("\\", "/")
    return f"/mnt/{drive_letter}{rest}"


def run_wsl(command: str, timeout: int = 35):
    return subprocess.run(
        ["wsl.exe", "-d", "Ubuntu", "bash", "-lc", command],
        capture_output=True,
        timeout=timeout,
    )


def append_bridge_log(label: str, **payload):
    try:
        BRIDGE_DEBUG_LOG.parent.mkdir(parents=True, exist_ok=True)
        BRIDGE_DEBUG_LOG.open("a", encoding="utf-8").write(
            json.dumps({"ts": time.time(), "label": label, **payload}, ensure_ascii=False) + "\n"
        )
    except Exception:
        pass


def backend_healthy() -> bool:
    result = run_wsl(f"curl -sS --max-time 3 {shlex.quote(WSL_BACKEND_BASE + '/api/health')}", timeout=10)
    return result.returncode == 0


def spawn_backend_detached() -> None:
    append_bridge_log("spawn_backend_start", script=str(WINDOWS_START_BACKEND_SCRIPT))
    process = subprocess.Popen(
      [
          "powershell.exe",
          "-NoProfile",
          "-ExecutionPolicy",
          "Bypass",
          "-File",
          str(WINDOWS_START_BACKEND_SCRIPT),
      ],
      stdin=subprocess.DEVNULL,
      stdout=subprocess.DEVNULL,
      stderr=subprocess.DEVNULL,
    )
    append_bridge_log("spawn_backend_launched", pid=process.pid)


def ensure_backend_running() -> bool:
    global LAST_BACKEND_SPAWN_TS

    if backend_healthy():
        return True

    with BACKEND_START_LOCK:
        if backend_healthy():
            return True

        now = time.time()
        if now - LAST_BACKEND_SPAWN_TS >= BACKEND_SPAWN_COOLDOWN:
            append_bridge_log("ensure_backend_running_spawn", now=now, last_spawn=LAST_BACKEND_SPAWN_TS)
            spawn_backend_detached()
            LAST_BACKEND_SPAWN_TS = now

    for _ in range(40):
        if backend_healthy():
            return True
        time.sleep(0.5)

    return False


class BridgeHandler(BaseHTTPRequestHandler):
    server_version = "XiaoxiongBridge/1.0"

    def do_GET(self):
        self.handle_request()

    def do_HEAD(self):
        self.handle_request(head_only=True)

    def do_POST(self):
        self.handle_request()

    def do_PUT(self):
        self.handle_request()

    def do_PATCH(self):
        self.handle_request()

    def do_DELETE(self):
        self.handle_request()

    def handle_request(self, head_only: bool = False):
        try:
            if self.path.startswith("/api/"):
                self.proxy_api(head_only=head_only)
                return

            self.serve_static(head_only=head_only)
        except BrokenPipeError:
            append_bridge_log("client_disconnect", path=self.path, method=self.command)
        except ConnectionResetError:
            append_bridge_log("client_reset", path=self.path, method=self.command)
        except Exception as exc:
            append_bridge_log(
                "handle_request_error",
                path=self.path,
                method=self.command,
                error=str(exc),
                traceback=traceback.format_exc(),
            )
            try:
                self.send_response(500)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.end_headers()
                if not head_only:
                    self.wfile.write(json.dumps({"success": False, "error": "bridge internal error"}).encode("utf-8"))
            except Exception:
                pass

    def serve_static(self, head_only: bool = False):
        target = self.path.split("?", 1)[0]
        if target in ("", "/"):
            target = "/index.html"

        resolved = (WSL_DIST / target.lstrip("/")).resolve()
        try:
            resolved.relative_to(WSL_DIST.resolve())
        except ValueError:
            self.send_error(403)
            return

        if not resolved.exists() or resolved.is_dir():
            resolved = WSL_DIST / "index.html"

        if not resolved.exists():
            self.send_error(404)
            return

        mime_type = mimetypes.guess_type(str(resolved))[0] or "application/octet-stream"
        try:
            data = resolved.read_bytes()
        except Exception as exc:
            append_bridge_log("serve_static_read_error", path=self.path, file=str(resolved), error=str(exc))
            self.send_error(500)
            return

        self.send_response(200)
        self.send_header("Content-Type", mime_type)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        if not head_only:
            self.wfile.write(data)

    def proxy_api(self, head_only: bool = False):
        content_length = int(self.headers.get("Content-Length", "0") or 0)
        body = self.rfile.read(content_length) if content_length else b""

        temp_path = None
        try:
            if not ensure_backend_running():
                self.send_response(502)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.end_headers()
                if not head_only:
                    self.wfile.write(json.dumps({"success": False, "error": "backend unavailable"}).encode("utf-8"))
                return

            command_parts = [
                "curl",
                "-sS",
                "-i",
                "-X",
                shlex.quote(self.command),
                "--connect-timeout",
                "10",
                "--max-time",
                "30",
            ]

            for header_name in ("Content-Type", "Authorization", "Accept"):
                header_value = self.headers.get(header_name)
                if header_value:
                    command_parts.extend(["-H", shlex.quote(f"{header_name}: {header_value}")])

            if body:
                os.makedirs(r"D:\codex\tmp", exist_ok=True)
                with tempfile.NamedTemporaryFile(delete=False, dir=r"D:\codex\tmp") as temp_file:
                    temp_file.write(body)
                    temp_path = temp_file.name
                command_parts.extend(["--data-binary", shlex.quote(f"@{to_wsl_path(temp_path)}")])

            command_parts.append(shlex.quote(f"{WSL_BACKEND_BASE}{self.path}"))
            bash_command = " ".join(command_parts)

            result = run_wsl(bash_command, timeout=35)

            if result.returncode != 0:
                error_text = result.stderr.decode("utf-8", errors="replace") or result.stdout.decode("utf-8", errors="replace")
                append_bridge_log("proxy_api_bridge_failed", path=self.path, method=self.command, error=error_text.strip())
                self.send_response(502)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.end_headers()
                if not head_only:
                    self.wfile.write(json.dumps({"success": False, "error": error_text.strip() or "backend bridge failed"}).encode("utf-8"))
                return

            raw = result.stdout
            header_blob, _, response_body = raw.partition(b"\r\n\r\n")
            if not response_body:
                header_blob, _, response_body = raw.partition(b"\n\n")

            header_lines = header_blob.decode("utf-8", errors="replace").splitlines()
            status_code = 200
            if header_lines:
                parts = header_lines[0].split()
                if len(parts) >= 2 and parts[1].isdigit():
                    status_code = int(parts[1])

            self.send_response(status_code)
            for line in header_lines[1:]:
                if ":" not in line:
                    continue
                name, value = line.split(":", 1)
                lower = name.strip().lower()
                if lower in {"connection", "transfer-encoding", "keep-alive", "content-length"}:
                    continue
                self.send_header(name.strip(), value.strip())
            self.send_header("Content-Length", str(len(response_body)))
            self.end_headers()
            if not head_only:
                self.wfile.write(response_body)
        finally:
            if temp_path and os.path.exists(temp_path):
                try:
                    os.remove(temp_path)
                except Exception as exc:
                    append_bridge_log("temp_cleanup_failed", path=temp_path, error=str(exc))

    def log_message(self, format, *args):
        append_bridge_log("request_log", client=self.address_string(), message=format % args)


class StableThreadingHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True


if __name__ == "__main__":
    try:
        append_bridge_log("bridge_boot", pid=os.getpid(), host=WINDOWS_HOST, port=WINDOWS_PORT, dist=str(WSL_DIST))
        os.chdir(str(WSL_DIST))
        server = StableThreadingHTTPServer((WINDOWS_HOST, WINDOWS_PORT), BridgeHandler)
        append_bridge_log("bridge_listening", pid=os.getpid(), host=WINDOWS_HOST, port=WINDOWS_PORT)
        print(f"windows bridge listening on http://{WINDOWS_HOST}:{WINDOWS_PORT}")
        server.serve_forever()
    except Exception as exc:
        append_bridge_log("bridge_fatal", error=str(exc), traceback=traceback.format_exc())
        raise
