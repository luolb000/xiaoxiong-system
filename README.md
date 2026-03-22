# 小熊学习成长计划

面向家庭学习场景的作业与成长系统。

当前仓库聚焦两条主线：
- 作业链路：群里发图，识别“今日作业 / 已完成作业”，进入后台并给家长查看
- 成长链路：每日任务、积分、特定奖励，以及后续的 `fanren` 游戏化模块

## 仓库结构

```text
xiaoxiong-system/
├─ backend/      后端 API、SQLite 数据层、作业识别与业务路由
├─ frontend/     Vue 3 + Vite 前端
├─ docs/         项目文档与任务板
├─ data/         其他项目数据
├─ game-script/  游戏玩法脚本与设定稿
└─ scripts/      本地桥接与辅助脚本
```

## 当前默认分支

- 默认开发分支：`main`
- GitHub 远程：`git@github.com:luolb000/xiaoxiong-system.git`

日常协作建议：
- 稳定开发直接在 `main`
- 大改动或实验功能再开分支
- 推送前先本地验证关键链路

## 本地启动

### 1. 启动后端

```bash
cd /home/luolb/.openclaw/workspace/xiaoxiong-system/backend
npm install
node server.js
```

健康检查：

```bash
curl http://127.0.0.1:3000/api/health
```

### 2. 构建前端

```bash
cd /home/luolb/.openclaw/workspace/xiaoxiong-system/frontend
npm install
npm run build
```

### 3. 启动 Windows 前端桥接

这个项目当前常用的是 Windows 侧桥接方式，把构建后的前端和 `/api` 代理一起暴露到 `5173`。

PowerShell：

```powershell
Start-Process python -ArgumentList '\\wsl.localhost\Ubuntu\home\luolb\.openclaw\workspace\xiaoxiong-system\scripts\windows_frontend_bridge.py' -WindowStyle Hidden
```

常用地址：
- 登录页：`http://127.0.0.1:5173/login`
- 局域网访问：`http://<你的局域网IP>:5173/login`

## 账号与角色

当前系统主要有两类角色：
- 家长端：用于作业管理、每日任务复核、特定奖励发放
- 学生端：用于查看今日任务、作业记录、错题与成长内容

测试账号以本地数据库当前状态为准。

## Git 提交流程

查看状态：

```bash
cd /home/luolb/.openclaw/workspace/xiaoxiong-system
git status
```

提交代码：

```bash
git add .
git commit -m "你的提交说明"
git push
```

如果要开功能分支：

```bash
git switch -c feature/your-topic
git push -u origin feature/your-topic
```

## 协作约定

- 目录内已存在 [AGENTS.md](./AGENTS.md)，用于记录项目协作规则
- 重要开发结论与阶段记录放在 `docs/`
- 新功能优先保证最小闭环，再补 UI 和扩展能力
- 作业链路相关需求优先级高于积分、奖励等外围功能

## 数据与忽略规则

仓库已忽略以下本地内容：
- `node_modules/`
- `.env`
- SQLite 数据库文件
- 构建产物与缓存文件

如果你新增了本地专用配置，记得同步更新 `.gitignore`。

## 后续方向

当前已接入：
- 作业管理
- 每日任务与复核
- 特定奖励

后续将继续推进：
- `fanren` 游戏模块
- 更完整的 AI 批改与错题整理
- 更稳定的局域网 / 群消息接入体验
