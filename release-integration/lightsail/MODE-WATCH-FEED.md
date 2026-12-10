# FLAP / Four.meme 快照性能改进

候选按 ikun.ca `phase2-v1.0.0` 开发。网站继续从服务端受控的快照路径读取。监控还是 SQLite 的唯一写入方。

- `feed.json` 保留项目卡片、最新 200 条提醒和来源状态。新提醒照既有流程立刻发出。单次来源状态更新复用已生成的项目摘要。
- `feed.json.history/` 按项目保存完整历史 JSON。文件名由项目 ID 的 SHA-256 生成，网站先核对项目仍在当前快照的列表里，再读取对应文件。展开「历史证据」才发出请求。
- `feed.json.status` 每 15 秒刷新 RPC 用量和连接统计。列表本身有内容更新时，也保留原有统计字段供旧读者使用。
- 网站按文件版本复用解析和补全结果。同一份响应的 ETag 命中后返回 304。

## 候选基线

监控按现场 `/opt/mode-watch` 源码制作补丁 [mode-watch-feed-performance.patch](mode-watch-feed-performance.patch)。在自己的隔离目录逐一核对下表文件，先执行 `git apply --check --whitespace=error-all`，再应用补丁。网站候选支持原先内嵌历史的快照，先接网站再切监控即可。监控启动后会生成历史文件，期间原快照仍可读。

| 既有监控文件 | SHA-256 |
| --- | --- |
| mode_watch.py | `0c0b5efb2ac6d381a355da141d1b923e8bd1b8b0031b10acf6dd14c3c21c5da2` |
| v2_state.py | `71ecff3e07c4af19a38d74163b50daa00969965ad0cb31f6ef8a69febfbf7ce1` |
| test_v41_runtime.py | `c99db9fdbc465011b407a24f4b0ac06ff268b8f93ce41e6845ead91f255b114a` |
| test_v431_runtime.py | `37b2ddf10f20b24748ca1e2218ee32d5991dd4eeec2eb734765054a25bae210b` |
| test_v43_wss.py | `a104ae50138af7d5bf7b6418721ad800bb4023c881f83097ea537d217087b4ad` |
| test_v4_discovery.py | `b6250b35e580f2710b660c93c86397f9921f5c65c361a3096b481c32dcbd07ca` |

## 本地验收

- 监控的 `python -X utf8 -m unittest discover -p 'test*.py' -q` 覆盖摘要字段等价、数据回滚、项目合并、新提醒先写出及断线恢复。同一轮内重复更新已有规则或提醒证据时，待刷新标记按主键去重，业务更新继续提交。
- 网站现有快照回归覆盖原子替换、旧快照、历史路径检查和 ETag 命中。Chrome 夹具验收新提醒语音、按需加载历史和 304 时保持安静。
- 用与线上规模相同的合成 SQLite 和快照对照旧流程。生产 CPU 或页面打开时延要在批准上线后单独计量。
