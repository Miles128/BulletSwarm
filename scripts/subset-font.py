#!/usr/bin/env python3
"""按当前界面文案裁剪 src/assets/fusion-pixel.woff2（需要安装 fonttools + brotli）。

用法：python3 scripts/subset-font.py
新增中文文案后重跑本脚本；遗漏的字符会回退到系统字体，不会白屏。
"""
from __future__ import annotations

import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FONT = ROOT / "src/assets/fusion-pixel.woff2"

# 参与扫描的运行期文本源：只保留界面会读取到的代码 / 数据 / 样式 / 页面
SOURCES = (
    sorted((ROOT / "src").rglob("*.ts"))
    + sorted((ROOT / "src/data").rglob("*.json"))
    + sorted((ROOT / "src/styles").rglob("*.css"))
    + [
        ROOT / "src/style.css",
        ROOT / "index.html",
        ROOT / "public/manifest.webmanifest",
        ROOT / "public/sw.js",
    ]
)


def collect_chars() -> str:
    chars: set[str] = {chr(code) for code in range(0x20, 0x7F)}
    for path in SOURCES:
        if path.name.endswith(".test.ts") or path.name == "headlessTest.ts":
            continue
        if path.exists():
            chars.update(path.read_text(encoding="utf-8", errors="ignore"))
    return "".join(sorted(chars))


def main() -> None:
    pyftsubset = shutil.which("pyftsubset")
    if not pyftsubset:
        sys.exit("未找到 pyftsubset，请先安装 fonttools（pip install fonttools brotli）")
    text = collect_chars()
    before = FONT.stat().st_size
    with tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False, encoding="utf-8") as f:
        f.write(text)
        chars_file = Path(f.name)
    tmp_out = FONT.with_suffix(".subset.woff2")
    try:
        subprocess.run(
            [
                pyftsubset,
                str(FONT),
                f"--text-file={chars_file}",
                "--flavor=woff2",
                "--no-hinting",
                f"--output-file={tmp_out}",
            ],
            check=True,
        )
        tmp_out.replace(FONT)
    finally:
        chars_file.unlink(missing_ok=True)
        tmp_out.unlink(missing_ok=True)
    after = FONT.stat().st_size
    print(f"字体子集完成：{before:,} → {after:,} 字节（{len(text)} 字符）")


if __name__ == "__main__":
    main()
