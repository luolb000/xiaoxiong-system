import base64
import mimetypes
from pathlib import Path

import requests


ROOT = Path("/home/luolb/.openclaw/workspace/xiaoxiong-system")
REFERENCES = ROOT / "game-script" / "fanren" / "references"
ASSETS = ROOT / "frontend" / "src" / "assets" / "fanren"

SPECS = [
    {
        "key": "hanli",
        "label": "韩立",
        "subtitle": "主角立绘",
        "source_url": "https://img.zcool.cn/community/689ce18be0ffdidd5k0tqz4940.png",
        "referer": "https://www.zcool.com.cn/work/ZNzIzODU3MDA=.html",
        "reference_path": REFERENCES / "characters" / "hanli-zcool-01.png",
        "asset_path": ASSETS / "characters" / "hanli-card-finalized.svg",
        "tone_start": "#16324a",
        "tone_end": "#4f7698",
        "line": "#b8d8f5",
        "image_x": 92,
        "image_y": 108,
        "image_width": 578,
        "image_height": 632,
    },
    {
        "key": "mo-dafu",
        "label": "墨大夫",
        "subtitle": "Boss 立绘",
        "source_url": "https://p3-sdbk2-media.byteimg.com/tos-cn-i-xv4ileqgde/c92da47323224597a383820921b6f08d~tplv-xv4ileqgde-resize-w:360.image",
        "referer": "https://www.baike.com/wikiid/2131370830492715954",
        "reference_path": REFERENCES / "bosses" / "mo-dafu-baike-01.jpg",
        "asset_path": ASSETS / "bosses" / "mo-dafu-card-finalized.svg",
        "tone_start": "#271720",
        "tone_end": "#6a4255",
        "line": "#e8c8d5",
        "image_x": 138,
        "image_y": 138,
        "image_width": 504,
        "image_height": 568,
    },
    {
        "key": "qingzhu",
        "label": "青竹蜂云剑",
        "subtitle": "法器卡面",
        "source_url": "http://i0.hdslb.com/bfs/archive/400541fa1940302f0a67d84598965cc2007cc052.jpg",
        "referer": "https://www.bilibili.com/video/BV1jJ4m1475F/",
        "reference_path": REFERENCES / "artifacts" / "qingzhu-bilibili-01.jpg",
        "asset_path": ASSETS / "artifacts" / "qingzhu-card-finalized.svg",
        "tone_start": "#14352d",
        "tone_end": "#3f8674",
        "line": "#b9ead9",
        "image_x": -86,
        "image_y": 76,
        "image_width": 910,
        "image_height": 742,
    },
]


def ensure_parent(path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)


def download_file(url: str, destination: Path, referer: str) -> None:
    ensure_parent(destination)
    response = requests.get(
        url,
        timeout=(20, 120),
        headers={
            "User-Agent": "Mozilla/5.0",
            "Referer": referer,
        },
    )
    response.raise_for_status()
    destination.write_bytes(response.content)


def to_data_uri(path: Path) -> str:
    mime = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
    encoded = base64.b64encode(path.read_bytes()).decode("ascii")
    return f"data:{mime};base64,{encoded}"


def build_card_svg(
    label: str,
    subtitle: str,
    image_uri: str,
    tone_start: str,
    tone_end: str,
    line: str,
    image_x: int,
    image_y: int,
    image_width: int,
    image_height: int,
) -> str:
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<svg width="768" height="1024" viewBox="0 0 768 1024" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="96" y1="70" x2="640" y2="950" gradientUnits="userSpaceOnUse">
      <stop stop-color="{tone_start}" />
      <stop offset="1" stop-color="{tone_end}" />
    </linearGradient>
    <linearGradient id="glass" x1="80" y1="80" x2="700" y2="920" gradientUnits="userSpaceOnUse">
      <stop stop-color="#FFFFFF" stop-opacity="0.22" />
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0.02" />
    </linearGradient>
    <clipPath id="portrait-clip">
      <rect x="70" y="108" width="628" height="676" rx="38" />
    </clipPath>
  </defs>
  <rect x="24" y="24" width="720" height="976" rx="44" fill="url(#bg)"/>
  <rect x="42" y="42" width="684" height="940" rx="34" stroke="{line}" stroke-width="3"/>
  <rect x="70" y="108" width="628" height="676" rx="38" fill="#0E1722"/>
  <g clip-path="url(#portrait-clip)">
    <image href="{image_uri}" x="{image_x}" y="{image_y}" width="{image_width}" height="{image_height}" preserveAspectRatio="xMidYMid slice"/>
    <rect x="70" y="108" width="628" height="676" fill="#071018" fill-opacity="0.16"/>
    <rect x="70" y="600" width="628" height="184" fill="url(#glass)"/>
  </g>
  <rect x="92" y="816" width="584" height="1" fill="{line}" fill-opacity="0.34"/>
  <text x="92" y="856" fill="#F8F4EE" font-size="60" font-weight="700" font-family="'Microsoft YaHei', 'PingFang SC', sans-serif">{label}</text>
  <text x="92" y="906" fill="{line}" font-size="26" font-family="'Microsoft YaHei', 'PingFang SC', sans-serif">{subtitle}</text>
  <text x="92" y="950" fill="#E7EDF6" fill-opacity="0.72" font-size="22" font-family="'Microsoft YaHei', 'PingFang SC', sans-serif">官方/准官方参考图统一卡面 · 家庭内部使用</text>
</svg>
"""


def main() -> None:
    for spec in SPECS:
        download_file(spec["source_url"], spec["reference_path"], spec["referer"])
        image_uri = to_data_uri(spec["reference_path"])
        svg = build_card_svg(
            label=spec["label"],
            subtitle=spec["subtitle"],
            image_uri=image_uri,
            tone_start=spec["tone_start"],
            tone_end=spec["tone_end"],
            line=spec["line"],
            image_x=spec["image_x"],
            image_y=spec["image_y"],
            image_width=spec["image_width"],
            image_height=spec["image_height"],
        )
        ensure_parent(spec["asset_path"])
        spec["asset_path"].write_text(svg, encoding="utf-8")
        print(f"built {spec['key']} -> {spec['asset_path']}")


if __name__ == "__main__":
    main()
