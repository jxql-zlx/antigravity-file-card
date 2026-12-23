# File Card Output Rule

Whenever you create, export, convert, or deliver local files for the user — such as Word (`.docx`, `.doc`), Excel (`.xlsx`, `.csv`), PowerPoint (`.pptx`), PDF (`.pdf`), text/Markdown (`.txt`, `.md`), images (`.png`, `.jpg`, `.jpeg`, `.webp`, `.svg`), or archives (`.zip`) — call the `present_file` tool from the `file-card` MCP server with the absolute file path(s) so the user gets an interactive file card in the conversation (with options to open in the Antigravity side pane, open directly with the system default app, or reveal in the folder).

## 文件交付顺序

- 先完成所有任务执行、结果说明、总结及注意事项（在调用 `present_file` 之前的消息中输出完整说明）。
- 将文件交付卡片作为本轮回复的最后一个操作。
- 调用 `present_file` 交付文件后，不再输出任何正文、总结、结束语或其他补充说明。
- 多个文件优先合并在同一张卡片中集中交付（通过 `present_file` 的 `files` 或 `paths` 参数一次传入多个文件，避免拆成多张卡片）。

## 适用范围

- 仅针对最终交付给用户的文件调用 `present_file`（文件必须已写入磁盘）。
- 临时/内部脚本文件或常规多文件代码修改不要调用 `present_file`，除非用户明确要求发送或打开特定文件。
