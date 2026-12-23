# GalRank · 深夜视觉小说档案馆

GalRank 是一个本地运行的视觉小说资料馆、排行榜与个人收藏柜。它从 VNDB 获取作品榜单、搜索结果和详情，同时把游玩状态、最爱、六维评分与短评保存在本机的 `data/profile.json` 中。

## 功能

- 浏览 VNDB Top 50 榜单。
- 搜索视觉小说并查看作品详情。
- 隐藏或显示敏感封面提示。
- 从 VNDB Top 500 随机推荐作品。
- 在详情抽屉里保存个人状态、六项评分和短评。
- 独立个人主页 `/profile.html`，展示所有已标记游戏。
- 个人主页支持状态筛选、排序、统计概览和卡片预览。
- 深夜档案馆主题、Top 5 首屏舞台和“命运抽选”弹层。
- 年代、篇幅、敏感封面筛选，并记住本地偏好。
- 个人评分雷达图、游玩状态分布、最近记录和最爱收藏。
- 个人档案 JSON 导出/导入与昵称修改。

## 运行要求

- Node.js 18 或更高版本。
- 能访问 VNDB API 的网络环境。
- 推荐使用 Chrome、Edge、Firefox 等现代浏览器。

Node.js 下载地址：https://nodejs.org/

## 快速启动

### Windows 双击启动

1. 解压项目压缩包。
2. 双击 `启动 GalRank.bat`。
3. 浏览器会自动打开 `http://localhost:5173`。
4. 使用结束后，关闭启动窗口或按 `Ctrl + C` 停止服务。

### 命令行启动

在项目目录打开终端，运行：

```bash
npm start
```

或直接运行：

```bash
node server.js
```

启动成功后访问：

```text
http://localhost:5173
```

个人主页地址：

```text
http://localhost:5173/profile.html
```

## 如何使用

### 榜单页

- 打开首页后会自动加载 VNDB Top 50。
- 使用顶部搜索框可以按标题搜索作品。
- 排序下拉框可调整榜单显示顺序。
- 勾选隐藏敏感封面后，带有敏感提示的封面会被遮罩。
- 点击任意游戏卡片可打开详情抽屉。
- 右侧随机推荐可以从 VNDB Top 500 中抽取一部作品。

### 详情抽屉

详情抽屉会显示：

- 标题、别名、发行年份。
- VNDB 评分、均分、票数。
- 制作方、时长、内容提示、标签和简介。
- VNDB 原始条目链接。
- 个人游玩状态、剧情、角色、美术、音乐、系统、总评和短评。

保存后，记录会写入本地 `data/profile.json`。

### 个人主页

点击顶部“个人主页”进入独立个人空间。

个人主页会展示：

- 已标记游戏总数。
- 已通关数量。
- 平均总评。
- 最近更新时间。
- 每个游戏的封面、状态、标题、六项个人评分、VNDB 评分、更新时间和短评。

可以使用状态筛选：

- 全部
- 想玩
- 在玩
- 已通关
- 搁置
- 弃坑

可以使用排序：

- 最近更新
- 个人总评
- VNDB 分数
- 年份
- 标题

点击个人主页里的游戏卡片，也可以继续打开详情抽屉并修改记录。

## 数据保存位置

个人数据保存在：

```text
data/profile.json
```

如果要备份个人记录，只需要复制这个文件。

如果要把空白版本发给别人，可以把 `data/profile.json` 改成下面这样：

```json
{
  "version": 2,
  "user": {
    "id": "local",
    "name": "本地玩家"
  },
  "entries": {}
}
```

## 打包给别人

推荐打包这些文件和文件夹：

```text
server.js
package.json
README.md
启动 GalRank.bat
public/
data/
```

不要打包这些开发目录：

```text
.git/
.codex/
.agents/
node_modules/
```

PowerShell 打包示例：

```powershell
Compress-Archive -Path server.js,package.json,README.md,'启动 GalRank.bat',public,data -DestinationPath GalRank-local-wiki.zip -Force
```

把 `GalRank-local-wiki.zip` 发给别人即可。

## 修改端口

默认端口是 `5173`。如果端口被占用，可以这样启动：

### Windows PowerShell

```powershell
$env:PORT=5180
npm start
```

然后访问：

```text
http://localhost:5180
```

### macOS / Linux

```bash
PORT=5180 npm start
```

## 常见问题

### 打开后页面一直加载失败

可能是网络无法访问 VNDB API。请检查网络连接，或稍后重试。

### 提示找不到 node

说明没有安装 Node.js，或安装后没有重启终端。请安装 Node.js 18 或更高版本。

### 双击启动后窗口一闪而过

请右键项目文件夹，选择“在终端中打开”，然后运行：

```bash
node server.js
```

终端会显示更具体的错误。

### 个人记录不见了

请检查 `data/profile.json` 是否被删除或覆盖。建议定期备份这个文件。

### 能否多人共用

当前版本是本地单用户版本，不包含登录、多用户、数据库或云同步。多人使用时，建议每个人保留自己的项目文件夹。
