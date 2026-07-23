# ODX Viewer

A browser-based viewer for **ODX/PDX automotive diagnostic databases**. Upload a file, explore the
diagnostic tree, encode requests, and decode PDU bytes — all client-side, no server required.

[English](#features) | [中文](#功能)

## Features

- **Tree browser** — hierarchical view of diagnostic layers, services, parameters, DOPs, comparams,
  flash data, and more
- **Encode / decode workbench** — fill request parameters to generate PDU bytes, or paste hex to
  decode back into named parameters
- **Response encoding** — encode positive/negative responses with triggering-request support
- **Search** — full-text search across services, parameters, and fault codes
- **Node compare** — side-by-side diff of two services or layers
- **Bilingual UI** — Chinese and English, switchable at runtime
- **Privacy-first** — files never leave your browser; all parsing runs in a Web Worker

## Quick start

Requires **Node 18+**.

```bash
git clone https://github.com/opendotadev/odx-viewer.git
cd odx-viewer
npm install
npm run dev
```

Open http://localhost:5173, upload a `.pdx` or `.odx` file, and start exploring.

A bundled `somersault.pdx` sample is included in `public/` for quick testing.

### Build for production

```bash
npm run build     # type-check (tsc) + Vite production bundle → dist/
npm run preview   # preview the production build locally
```

The output is a static site — deploy `dist/` to any static host (Vercel, Netlify, GitHub Pages, etc.).

### Run tests

```bash
npm test
```

## How it works

```
browser ─── drop/upload .pdx ──▶  Web Worker
                                   ├─ JSZip: unzip PDX container
                                   ├─ xmldom: parse ODX XML documents
                                   ├─ odxtools-ts: resolve ODXLINK refs, build model
                                   └─ tree-builder / codec-service: project into TreeNode + encode/decode
                                         │
                                         ▼
                                   Main thread (React)
                                   ├─ TreeView: expandable diagnostic tree
                                   ├─ SearchPanel: full-text search
                                   ├─ DetailPanel: attribute inspector + compare
                                   └─ EncodeDecodePanel: encode form + hex decode
```

All parsing and encoding runs off the main thread in a Web Worker. The loaded database stays in
worker memory; the UI communicates via a typed RPC protocol (`WorkerRequest` / `WorkerResponse`).

### Key directories

```
src/
├── lib/odxtools/     # TypeScript ODX parsing library (PDX/ODX reader, ODXLINK resolver, codec)
├── lib/odx-web/      # tree-builder + codec-service (project model → UI DTOs)
├── worker/           # Web Worker + RPC client
├── components/       # React components (TreeView, DetailPanel, EncodeDecodePanel, SearchPanel, …)
├── api.ts            # DTO type definitions (TreeNode, EncodeForm, DecodeResult, …)
├── i18n.tsx          # bilingual translations (zh/en)
└── styles.css        # all styles (design tokens, dark mode, responsive)
```

## License

This project is licensed under the **Apache License 2.0 with Commons Clause**.

**TL;DR**: free for personal and non-commercial use. Commercial use (selling the software or a
product/service whose value substantially derives from it) requires a separate commercial license
from [opendota](https://github.com/opendotadev).

See [LICENSE](LICENSE) for the full text.

---

## 功能

- **树形浏览器** — 诊断层、服务、参数、数据对象、通信参数、刷写数据等的层级视图
- **编码/解码工作台** — 填写请求参数生成 PDU 字节，或粘贴十六进制解码为参数
- **响应编码** — 支持编码肯定/否定响应，含触发请求
- **搜索** — 跨服务、参数和故障码的全文搜索
- **节点对比** — 两个服务或诊断层的逐项对比
- **双语界面** — 中文和英文，运行时切换
- **隐私优先** — 文件不离开浏览器，所有解析在 Web Worker 中完成

## 快速开始

需要 **Node 18+**。

```bash
git clone https://github.com/opendotadev/odx-viewer.git
cd odx-viewer
npm install
npm run dev
```

打开 http://localhost:5173，上传 `.pdx` 或 `.odx` 文件即可浏览。

`public/` 目录中包含一个 `somersault.pdx` 示例文件可供快速测试。

## 许可证

本项目采用 **Apache License 2.0 + Commons Clause** 许可。

**简要说明**: 个人和非商业使用免费。商业使用（销售本软件或其价值主要来源于本软件功能的产品/服务）需从
[opendota](https://github.com/opendotadev) 获取商业许可。

详见 [LICENSE](LICENSE)。
