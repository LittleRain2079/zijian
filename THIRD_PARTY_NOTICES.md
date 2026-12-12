# 第三方数据与开源许可 / Third-Party Notices

「字间 ZiJian」的分发产物是一个 HTML 文件，里面打包了下面列出的开源软件，以及由下面列出的数据生成的派生数据。谨致谢意。

## 已打包进产物的软件（均为 MIT 许可）

### React、React DOM、scheduler

Copyright (c) Meta Platforms, Inc. and affiliates. <https://react.dev>

### pinyin-pro

Copyright (c) 2022-present zh-lx. <https://github.com/zh-lx/pinyin-pro>

用于汉字注音、多音字读音枚举，以及构建期的同音字索引生成。

## 用于生成派生数据的数据文件（均为 MIT 许可）

原始数据不进入产物，下面的脚本把它们整理成 `src/data/` 里的派生数据。

### 《通用规范汉字表》字表、声旁规律表 — hanzi（HanziJS）

Copyright (c) 2012-2014 Jeremiah Daneil de la Rouviere. <https://github.com/nieldlr/hanzi>

- `tongyong-guifan-2013.txt`：一级字表（第 1–3500 号）和二级字表（第 3501–6500 号），由 `scripts/gen-chars.mjs` 生成 `LEVEL1`、`LEVEL2`。
- `phonetic_sets_regularity_one/two`：声旁规律表，用来生成「形近字族」；另含人工整理的常见易混字组。

### 词频词典 `jieba.dict.utf8` — cppjieba

The MIT License (MIT), Copyright (c) 2013. <https://github.com/yanyiwu/cppjieba>

该词典沿用自结巴分词（jieba）项目。`scripts/gen-dict.mjs` 从中取出词频不低于 100、长度不超过 8 个汉字的词条，生成 `src/data/dict.ts`，用于确定性的分词。

### 同音字索引

由 `scripts/gen-chars.mjs` 在构建期调用 pinyin-pro 逐字计算生成，不来自任何词典。

## MIT License 全文

以上各组件均依据下述 MIT 许可证使用。

```text
Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
