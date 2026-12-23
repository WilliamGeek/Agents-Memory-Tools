# Agents Memory Tools

<p align="center">
  <strong>跨平台智能体会话检索、记忆归档、Token 审计与格式迁移工具</strong>
</p>

<p align="center">
  <a href="#核心功能演示">核心功能</a> •
  <a href="#为什么开发这个工具">设计背景</a> •
  <a href="#快速上手">快速上手</a> •
  <a href="#多平台会话路径索引指引">路径索引指引</a> •
  <a href="#许可证与开源声明">许可证</a> •
  <a href="README_EN.md">English Documentation</a>
</p>

---

## 为什么开发这个工具

日常开发往往不会只用一个 AI 编程工具。Antigravity、Claude Code、Codex、GitHub Copilot、Trae、WorkBuddy、豆包等产品各自保存会话，底层格式包括 SQLite（`state.vscdb`）、按行分割的 JSONL、分层目录，以及带私有 schema 的状态库。最直接的麻烦有三个：

1. **会话散落在不同目录里**，想把一段调试过程或一套提示词搬到另一个工具，只能重新复制粘贴。
2. **部分 IDE 没有全局历史检索**。会话数量上来以后，想找几周前的一条排错记录，只能翻列表。
3. **格式迁移总有边界情况**。厂商协议更新很快，只靠转换器无法覆盖所有版本；但原始会话文件本身通常还在磁盘上。

Agents Memory Tools 采用**双轨设计**：转换轨负责已适配平台的格式转换和目标目录写入；绝对路径轨保留每个会话的源文件路径，遇到未适配的格式，也能把原始文件直接交给新的 Agent。

它不替代 IDE，也不接管账号，只把本机会话整理成一个可检索、可迁移的本地工作台。当前界面是左侧工作区与工具、中间会话列表、右侧详情 Inspector 的三栏 Console，支持浅色与暗色主题。

---

## 核心功能演示

> 以下截图来自当前版本的实际运行界面。示例工作区索引了 **6 个平台、1,191 个会话（含 134 个子对话）、4.69 GB 会话文件、4.57B Tokens**；不同机器上的平台、数量和体积会随本地安装情况变化。

### 1. 工作台总览

启动后自动扫描已登记的目录，左侧汇总平台分布，底部「本地索引」显示全库会话数、体积与 Token 总量；主区域顶部给出当前视图的收录、匹配、体积和 Tokens。会话列表按行排列，每行直接展示平台、交互步数、文件大小、Token 用量和可复制的源文件绝对路径。

列表每 15 秒、状态每 30 秒自动刷新；右上角「刷新数据」会立即重新扫描全部目录。控制台与 API 只在本机 `127.0.0.1` 监听。

![工作台总览](docs/images/01_workbench_overview.png)

---

### 2. 平台筛选与会话操作

左侧导航可按 Antigravity、Claude Code、Codex、WorkBuddy、Trae、豆包等平台切换视图，数量随本机安装情况显示。顶部的筛选框支持按标题、别名、UUID 或路径过滤，按 `/` 可直接聚焦。

鼠标悬浮到某一行时，右侧出现三个行内操作：**定位源文件**、**迁移**、**删除**；指标行的「路径」按钮常驻，点击即可复制绝对路径。豆包会话优先显示客户端里的官方标题，首提示词和工作区产物名保留为检索别名，因此列表标题和搜索都能对上真实会话。

左侧的「折叠同源分叉」用于收起同一条对话派生出的分叉副本，只保留主副本。

![平台筛选与会话操作](docs/images/02_platform_filter_actions.png)

---

### 3. 检索：会话与消息一起查

顶栏的「检索全部会话」或快捷键 `Ctrl+Shift+F` 会打开跨平台全局检索。输入一个关键词后，同时返回：

- **会话**：按会话标题、别名、路径聚合，并显示命中消息数；
- **消息**：基于全文索引定位到具体会话的具体轮次，显示角色标签与命中摘录；
- **全部**：合并上述两类结果。

结果区显示总命中数与耗时，点击任意会话或消息会直接打开右侧详情并跳到对应轮次。

![全局检索：会话与消息](docs/images/03_global_search.png)

---

### 4. 会话详情：右侧 Inspector

点击任意会话行，会在右侧打开详情面板，不打断左侧列表浏览。详情头部展示平台、时间、事件数、轮次数，以及专注阅读、复制绝对路径、定位文件、迁移、删除和关闭按钮；下方是轮次导航与会话内搜索。

每一轮按「用户指令 → 思考 → 行动 → 回复」拆开。用户指令里的系统注入内容默认折叠并提示过滤字数，可在「原始记录」与「净化后」之间切换；同一轮有多条 assistant 消息时，中间的进度说明归入思考轨，只有最后一条作为正式回复。豆包正文支持只读云端同步，首次打开缓存时会在顶部提示同步状态，完成后自动刷新。

![豆包会话详情](docs/images/04_session_detail_doubao.png)

---

### 5. 思考轨：统一 Markdown 渲染

思考轨使用紫色标题与左侧轨道。折叠状态下显示思考段数、总字数和首段摘要；展开后按时间顺序展示每段思考，并标注时间与字符数。思考正文统一走 Markdown 渲染，列表、加粗、代码块和标题都会正常排版，不再退化成纯文本 `pre`。

右上角的「展开全部 / 收起全部」可一次展开当前会话内所有思考与行动轨道。

![豆包《文献作业》思考轨展开](docs/images/05_thinking_tracks_markdown.png)

---

### 6. 行动轨与工具语义色

行动轨使用蓝色标题。折叠时给出工具类别计数，例如「检索定位 ×1 · 终端 ×5 · 环境切换 ×7 · 工具 ×2」；展开后每个工具调用是一张卡片，带有中文工具标签和关键参数摘要。检索定位、终端命令、环境切换、文件读写、任务/子代理等类别使用不同的语义色，点击卡片可查看完整参数与输出。

不同平台里同名工具可能叫法不同，详情层会统一映射到可读的中文标签。

![豆包多轮会话行动轨与工具语义色](docs/images/06_action_tracks_tools.png)

---

### 7. 跨平台一致的详情呈现

豆包、Codex 等平台的详情使用同一套轮次结构、思考/行动配色、Markdown 渲染和字体栈。平台特有的日期前缀会在标题中剥离，思考段落无论来自哪种协议格式都使用相同的紫色轨道和阅读样式，方便在不同工具之间横向对照。

![Codex 会话详情](docs/images/07_cross_platform_codex.png)

---

### 8. 会话内检索与轮次导航

详情工具栏提供首条、上一条、下一条、末条以及数字输入框，输入轮次后回车即可跳转；未加载的轮次会按需读取对应分片，列表底部也可继续加载剩余轮次。会话内搜索框支持即时高亮命中，显示「当前命中 / 总数」，`Enter` 跳到下一个命中，`Shift+Enter` 回到上一个。

![会话内检索与轮次导航](docs/images/08_in_session_search.png)

---

### 9. 子对话面板与子会话详情

带有子代理会话的父会话会在行内显示「子对话 N」标记。点击后展开行内子对话面板，按类型分组，列出每个子对话的标题、步数、大小、Token 和可复制的绝对路径；悬浮行时出现与主列表一致的定位、迁移、删除三个图标，信息保持单行，不会把控件挤成竖排。

点击子对话即可在右侧打开详情，顶部提供「父会话」返回入口。子对话详情的底部同样会归集到父会话关系中，不会混进顶层会话列表。

![Antigravity 子对话行内面板](docs/images/09_subagent_panel.png)

![子对话详情与父会话入口](docs/images/10_child_detail.png)

---

### 10. 浅色与暗色主题

顶栏的月/太阳按钮切换浅色与暗色主题，选择会保存在本地。列表、详情、弹窗、抽屉和子对话面板同步换肤；暗色下思考轨仍保持紫色、行动轨保持蓝色，并调整对比度保证可读。

![暗色主题下的豆包多轮详情](docs/images/11_dark_theme.png)

---

### 11. Token 统计与排序

顶部指标区把「收录」「匹配」「体积」「Tokens」分开展示，左侧「本地索引」使用全库口径，避免当前筛选把全局统计缩小。列表中的 Token 数字优先采用客户端自己写入的真实用量；没有真实用量记录的平台回退到 `tiktoken` 估算，并以 `≈` 标记。

排序菜单支持最近活跃、创建时间、文件大小、Token 数量、交互步数、标题名称、平台类型，并可通过右侧按钮切换升降序。下方的示例按 Token 数量降序排列。

![Token 用量与排序](docs/images/12_token_sort.png)

---

### 12. 会话迁移

迁移向导会先展示源会话的平台、步数、体积和标题，再选择目标平台。当前版本内置 18 个目标适配器：

`Claude Code`、`Codex`、`PI`、`OMP`、`OpenCode`、`GitHub Copilot`、`Antigravity`、`Cursor`、`Vibe`、`Muse`、`Qwen`、`Kimi`、`Grok`、`Kilo`、`OpenHands`、`Hermes`、`Mastra Code`、`Devin`。

迁移产物写入目标平台的原生存储目录，可直接被目标平台识别；原会话不做改动。

![跨平台会话迁移向导](docs/images/13_migration_wizard.png)

---

### 13. 批量管理

「批量管理」是一个侧边抽屉，可按智能体平台、存储大小（B/KB/MB）、对话步数、最后活跃时间（早于/最近 N 天，或指定日期前后）组合筛选。结果表展示平台、标题、步数、大小、存储形态和最后活跃时间。

可以全选当前筛选结果或逐条勾选，底部选择目标平台后执行批量迁移或批量删除。删除会连同子代理会话一并清理，需要二次确认；批量迁移沿用单会话的目标目录校验。

![批量管理抽屉](docs/images/14_batch_management.png)

---

### 14. 扫描目录管理

「扫描目录」弹窗列出每个平台的物理根目录、扫描状态和当前收录会话数。当前工作区登记了 9 个根目录，覆盖 Antigravity 的三套目录、Claude Code、Codex 的两个目录、GitHub Copilot，以及 Trae 的两套目录。

自定义安装、便携版或放在其他盘的工具，可以在底部选择平台、填写路径后点击「登记目录」；移除目录只会从索引中移除，不会删除原始会话文件。点击顶栏「刷新数据」会重新扫描并更新索引，不需要重启服务。

![扫描目录管理](docs/images/15_directory_manager.png)

---

## 快速上手

### 环境要求

- Windows 10/11
- Python 3.10+
- Node.js 20+（只在构建前端工作台时需要）
- Rust / Tauri 工具链（仅在自行构建桌面端安装包时需要）

### 安装运行

```bash
# 1. 克隆代码仓库
git clone https://github.com/WilliamGeek/Agents-Memory-Tools.git
cd Agents-Memory-Tools

# 2. 创建并激活虚拟环境
python -m venv .venv
.venv\Scripts\activate

# 3. 安装依赖
pip install -r requirements.txt

# 4. 构建前端工作台（产物导出到 frontend/out）
cd frontend
npm install
npm run build
cd ..

# 5. 启动统一控制台
python web_app.py
```

启动后访问 `http://127.0.0.1:18922`。Python 服务端在同一端口托管 React 静态工作台和 API，不需要额外启动 Node.js 常驻进程；如果本地还没有前端构建产物，会自动回退到内置基础控制台。

### 桌面端

仓库同时包含 Tauri 桌面端（`src-tauri/`）与统一构建脚本 `scripts\build_all.ps1`。脚本会构建 sidecar、桌面外壳和 NSIS 安装包，产物输出到 `release/`。桌面端与网页版共用同一套 Python sidecar、索引数据库和 Console 前端，切换主题、筛选、详情和迁移等行为保持一致。

---

## 多平台会话路径索引指引

Agents Memory Tools 启动时会扫描常见安装路径。自定义安装目录可以在「扫描目录管理」里手动添加。下面是当前版本常用的 Windows 路径，实际路径以本机安装为准。

### 1. 常见平台存储路径

| 平台 | 常见 Windows 路径 | 主要存储载体 |
| :--- | :--- | :--- |
| **Antigravity IDE** | `%USERPROFILE%\.gemini\antigravity\`、`%USERPROFILE%\.gemini\antigravity-cli\`、`%USERPROFILE%\.gemini\antigravity-ide\` | SQLite / JSONL / `brain/` |
| **Claude Code** | `%USERPROFILE%\.claude\` | `sessions/*.jsonl`、项目历史 |
| **Codex** | `%USERPROFILE%\.codex\` 或自定义工作目录 | `sessions/*.jsonl` |
| **GitHub Copilot** | `%USERPROFILE%\.copilot\`、`%APPDATA%\Code\User\workspaceStorage\` | `state.vscdb` |
| **Trae / Trae CN** | `%APPDATA%\Trae CN\User\`、`%USERPROFILE%\.trae-cn\memory\` | `state.vscdb`、`session_memory_*.jsonl`、加密 `database.db` |
| **WorkBuddy** | `%USERPROFILE%\.workbuddy\projects\` | `*.jsonl`、`subagents/*.jsonl` |
| **豆包** | `%LOCALAPPDATA%\Doubao\User Data\Default\.doubao\agent_mode\workspace\.sessions\` | IndexedDB 元数据、`trajectory.jsonl`；官方标题来自本地元数据，正文可选只读云端同步 |

Trae CN 新版会把部分会话正文写入 `ModularData\ai-agent\database.db` 的加密库。这个库不是普通 SQLite 文件，直接挂载只能看到表结构或空壳数据；需要先用项目内的本地导出流程生成可读快照，再把快照目录加入扫描。不要把数据库密钥、解密产物或含个人正文的缓存提交到公开仓库。

### 2. 使用你的 AI 智能体辅助定位路径

不确定某个 IDE 把会话放在哪里时，可以把下面这段提示词发给当前使用的编程助手：

```text
请帮我排查当前开发环境中，你（当前使用的 AI 编程工具）存放用户历史聊天记录、会话数据库或上下文缓存的具体物理路径。
请重点检查：
1. %USERPROFILE% 下以点开头的隐藏目录（如 .cursor、.claude、.gemini、.codex、.trae-cn 等）；
2. %APPDATA% 和 %LOCALAPPDATA% 下该 IDE 的 workspaceStorage、globalStorage 或 state.vscdb；
3. 输出确认存在的完整绝对路径，并说明对应文件是主数据库、日志还是正文缓存。
```

拿到路径后，在「扫描目录管理」中新增对应根目录，点击「刷新数据」即可建立索引。索引只读取文件，不会修改源会话。

### 3. 关于绝对路径索引

Agents Memory Tools 为每条会话保留源文件绝对路径，列表行和详情页都提供复制路径的按钮。这个设计的用途不是展示路径，而是让你在格式适配失败时仍有一条退路：直接打开源文件，把原始内容投喂给新的 Agent，或者交给人工检查。

---

## 许可证与开源声明

本项目采用 **[CC BY-NC-SA 4.0（知识共享-署名-非商业性使用-相同方式共享 4.0 国际许可协议）](LICENSE)** 发布。

### 权责简要说明

- **允许**：个人开发者免费学习、本地运行、Fork 代码并进行修改优化；
- **禁止**：未经许可将本项目用于商业运营、闭源打包转售或任何形式的商业盈利；
- **共享**：基于本项目修改并公开的版本，需以相同或兼容的非商业协议继续共享，并保留原项目出处。

项目名称、界面设计与文档由作者维护。引用本项目代码或截图时，请保留仓库链接和版权说明。

### 致谢

- 跨智能体会话迁移的底层抽象参考了 [session-migrate](https://github.com/mizchi/session-migrate)（MIT 许可证），在此向原作者团队表示感谢。
- Token 统计优先采用各客户端自身写入的用量记录，估算回退到 OpenAI `tiktoken`；HuggingFace `tokenizers` 作为可选的开放模型词表支持保留。