<p align="center"><img src="assets/icon.png" alt="" width="112" height="112"></p>

<h1 align="center">Oohki</h1>

<p align="center">
  Mac 上的个人智能体，也有 iPhone App。<br>
  你只跟 Oohki 说话，它带着 Bot 干活，要紧的事先问你。
</p>

<p align="center">
  <a href="README.md">English</a> · <b>简体中文</b>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/hero-dark.webp">
    <img src="docs/readme/hero-light.webp" width="100%" alt="Mac 上的 Oohki：它自己的 Bot、一个团队和一个进行中的目标；前面是 iPhone App，一个 Bot 正在等你点头。">
  </picture>
</p>

> 现状：v0.7.0，还很早期。苹果芯片的 Mac 可以[直接下载](#怎么启动)。用真实模型跑的时间也还不长。

[能做什么](#能做什么) · [Mac 和 iPhone](#mac-和-iphone) · [什么会问你](#什么会问你什么留在你这里) · [怎么启动](#怎么启动) · [参与](#参与)

## 能做什么

### 说出你想要的结果

小事 Oohki 自己做。大一点的事，它会先给你一张目标卡：最后要有什么、怎么算做到、哪些 Bot 来做。你点了「Yes」，它们就自己往下做，最多做 24 件任务，然后停下来等你。中途随时可以叫停。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/goal-dark.webp">
    <img src="docs/readme/goal-light.webp" width="100%" alt="Oohki 举着手，给出一张目标卡：要做什么、怎么算做到、谁来做，下面是 Yes 和 No 两个按钮。">
  </picture>
</p>

### 长期的事，单独建一个团队

Oohki 有自己的 Bot，每个都有自己的分工、对话、记忆和文件夹。要做上几个星期的事，就给它一个团队：一位主管跟你对话，下面是它的 Bot、目标和群聊，谁在做什么一眼就能看到。点 Oohki 旁边的「+」就能建，直接说一声也行。团队里说过什么，Oohki 需要时可以去查；你说一声，它就把事情转交过去。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/team-dark.webp">
    <img src="docs/readme/team-light.webp" width="100%" alt="群聊：三件活已经做完，主管贴出一张厨房平面图，还有两个 Bot 正在干活。">
  </picture>
</p>

### 最后由你说了算

需要你同意的事，会出一张卡片，写清楚它打算做什么。卡片不挡你说话：你直接打字，卡片就收起来，它先读你写的。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/ask-dark.webp">
    <img src="docs/readme/ask-light.webp" width="100%" alt="一个 Bot 想往你的文件夹里写一个文件，卡片上是全文，下面是 Yes 和 No 两个按钮。">
  </picture>
</p>

### 还有这些

- **到点自己做**：每天早上、每周哪几天，或者某一天做一次。
- **记住你说过的**：记的是你的原话，对所有事都适用的，每个 Bot 都知道。每一条都可以改、可以删。
- **做好的东西随手打开**：网页、游戏、文档和图片都列在对话旁边，点一下就开。
- **什么都能发给它**：图片、PDF、Word、Excel、幻灯片和别的文件。
- **接上你在用的服务**：只要对方支持 [MCP](https://modelcontextprotocol.io)，比如任务、笔记、日历。
- **当面纠正某个 Bot**：在它自己的对话里直接说，派活给它的那一位也会知道。

## Mac 和 iPhone

Bot 在 Mac 上干活，东西也都存在 Mac 上。不在电脑前的时候，用 iPhone App 找它们。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/iphone-dark.webp">
    <img src="docs/readme/iphone-light.webp" width="100%" alt="iPhone App 的三个页面：Chat 是 Oohki、它的 Bot 和各个团队，Now 是等你决定的和正在做的，Made 是它们做好的东西。">
  </picture>
</p>

- **Chat**：跟 Oohki 说，跟团队的主管说，或者跟某个 Bot 说。
- **Now**：回答等着你的事，看看眼下在做什么。
- **Made**：打开它们做好的网页和文档。

手机上不跑 Bot，所以 Mac 要醒着。手机通过 [Tailscale](https://tailscale.com) 连到 Mac，两边都要装。Oohki 不向公网开放任何东西。

界面目前只有英文，你可以用中文跟它说话。

## 它是怎么工作的

1. 你说一句话。这句话先写进硬盘，所以不会丢。
2. Oohki 自己做，派给某个 Bot，或者给你一张目标卡。
3. Bot 在你的 Mac 上、在各自的文件夹里干活，做完告诉 Oohki。
4. Oohki 告诉你结果，做好的东西点一下就能打开。

每个 Bot 跑在什么上面，由你选：

| 跑在 | 你需要 |
|---|---|
| [Claude Code](https://code.claude.com) 或 [Codex](https://developers.openai.com/codex) | 电脑上装好，并且你自己登录过。用的是你自己的套餐额度。 |
| 用密钥的模型 | Anthropic、OpenAI、DeepSeek、OpenRouter，或者其他兼容 OpenAI 接口的服务的密钥。 |
| 你电脑上的本地模型 | 它的地址。 |

只有跑在 Claude Code 或 Codex 上的 Bot 能搜索网页。用密钥的 Bot 只能读你给的网页，以及从中找到的链接。

## 什么会问你，什么留在你这里

| 不用问你 | 你同意了才做 |
|---|---|
| 在它自己的文件夹里干活 | 看你的文件夹，以及在里面的每一次改动 |
| 读公开网页（可以在设置里关掉） | 上传到 GitHub |
| 记住你刚说的话 | 第一次读你接上的服务（Oohki 和各团队的主管可以直接读），以及在里面改动任何东西 |
| 把活派给别的 Bot | 开始一个目标、加一个 Bot |
| 给自己定一天，回来看做过的事结果如何 | 反复做一件事，或者有变化时就做 |

如果你给目标定了时间，比如三天，它们就不会一直等你：十分钟没有答复的，就先不做这一步，绕过去继续。

- **留在 Mac 上的**：对话、记忆和文件都在 `~/.oohki`，密钥在 Mac 的钥匙串里。
- **会离开 Mac 的**：Bot 干活时用到的内容，会发给你为它选的模型，以及它用到的网站和服务。
- **关在沙盒里**：命令只在 macOS 的沙盒里跑，谁点了同意都一样。其他系统上还没有沙盒。
- **有上限**：最多用多少内存、硬盘和 CPU，用密钥的模型最多花多少钱，都由你定。一开始是每天 5 美元、每月 50 美元。
- **更新之前**：新版本第一次打开时，会先把保存的内容复制一份放在旁边（不含 Bot 做的文件）。最近三份在 `~/.oohki/copies`。

## 怎么启动

**[下载安装包](https://github.com/vincemakes/oohki/releases/latest)**：适合苹果芯片、macOS 13 或更新的 Mac。打开 `Oohki-….dmg`，把 Oohki 拖进“应用程序”，再从那里打开。安装包有签名，也通过了苹果的检查。然后打开 Settings 里的 Models，选好 Bot 跑在什么上面，也就是上面表格里三样中的一样。Oohki 不会自己检查更新，新版本也在同一个地方下载。

如果新版本不好用：先退出它，把它放在旁边的那份内容放回去，再装回之前的版本。这之后说过的话就没有了。在终端里运行下面这行，把 `NAME` 换成那份的名字：

```sh
cd ~/.oohki/copies/NAME && rm -rf ../../sessions ../../*.sqlite* && cp -R . ../..
```

也可以从源码启动，需要 [Node](https://nodejs.org) 22.18 或更新的版本：

```bash
git clone https://github.com/vincemakes/oohki.git
cd oohki
npm install
npm run desktop
```

- **做成一个程序**：`npm run app` 会生成 `dist/Oohki.app`，签名只在你自己的 Mac 上有效。
- **不要窗口**：`npm start` 会打印一个地址，用浏览器打开。同一个文件夹同时只能有一个 Oohki 在用。
- **iPhone App**：用 Xcode 26 或更新的版本，从 [`ios`](ios/README.md) 构建，还没有上架 App Store。装好后打开 Settings 里的 Phone，扫一下码。

## 做到哪了

- **在你的 Mac 上用**：能用，还很早期。
- **在手机上用**：能用，刚做好不久。
- **电脑关着也能用**：还没开始。

Oohki 建在 [kiso](https://github.com/vincemakes/kiso) 上：智能体的循环、工具，以及每一步的记录，都来自 kiso。为什么这样设计，写在[决策记录](docs/adrs)里。

## 参与

请看 [CONTRIBUTING.md](CONTRIBUTING.md)。简单说：先有计划再动手，测试先红后绿，提交信息用英文。安全问题请看 [SECURITY.md](SECURITY.md)。

```bash
npx install-electron   # 只需一次，窗口的测试要用
npm run check          # 类型、分层、私有名称、语言
npm test               # 页面的测试需要 Chrome
```

## 许可

[Apache License 2.0](LICENSE)。「Oohki」这个名字和标志不授权给分支或衍生产品使用，见 [NOTICE](NOTICE)。
