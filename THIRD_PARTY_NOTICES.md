# 第三方组件与素材来源

本项目包含修改过的上游代码、游戏资源和离线规则。以下是来源清单，未对整仓授予统一的再许可。

## Backyard Monsters Refitted

冻结来源为 [backyard-monsters-refitted](https://github.com/bym-refitted/backyard-monsters-refitted/tree/c63ca7736e3fef0f9b57ab8ec9ba9d021acc17ed)，提交 `c63ca7736e3fef0f9b57ab8ec9ba9d021acc17ed`。该版本的许可文本为 [PolyForm Noncommercial 1.0.0](public/bym-original/LICENSE.txt)，另附 [Markdown 副本](public/licenses/bym-PolyForm-Noncommercial-1.0.0.md)。分发时请保留适用声明，核对允许用途。

- `public/bym-original/catalog.json` 提取自 YARD_PROPS.as、CREATURELOCKER.as、GLOBAL.as 和 SPRITES.as。随工程保留的原版 assets 文件及其哈希见 [清单](public/bym-original/asset-manifest.json)。
- 浏览器端读取导出的贴图、音效、动画和数值数据。服务端复用项目随附的规则函数。工具链相关声明保留在 [第三方运行时声明](public/bym-original/native-runtime-NOTICE.txt)。

## 其他组件

Perlin 材质生成使用 SVG feTurbulence 参考算法。Copyright © 2015 W3C® (MIT, ERCIM, Keio, Beihang)。详见 [W3C Software and Document License](public/licenses/W3C-2015.txt)。

城防数字使用由现有字形轮廓转换的 [defense.woff](public/assets/ui/hud/profile/defense.woff)。其余文字通过字体族名称调用设备上的字体。

浏览器使用 fflate 解压显示尺寸的建筑图包，许可文本见 [fflate MIT](public/licenses/fflate-MIT.txt)。

Node 依赖的具体版本见 [锁文件](package-lock.json)，许可条件以各依赖随附内容为准。

## 素材范围

上游嵌入美术、字体、音效和后续制作或替换的三国资源需分别核对来源与使用范围。导出、转译、修改或在协作仓库中包含文件都不代表已经获得公开再分发许可。发布前应核实相应授权。

## 军团模块的内嵌依赖

[local-server/original-alliance-rules.js](local-server/original-alliance-rules.js) 包含以下组件的代码或数据。

<details>
<summary>zod 4.6.5 (MIT)</summary>

~~~text
MIT License

Copyright (c) 2025 Colin McDonnell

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
~~~

</details>

<details>
<summary>bad-words 4.1.5 (MIT)</summary>

~~~text
The MIT License (MIT)

Copyright (c) 2015 Michael Price

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software is furnished to do so,
subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
~~~

</details>

<details>
<summary>badwords-list 2.0.1-4 (MIT)</summary>

~~~text
The MIT License (MIT)

Copyright (c) 2013 Maurice Butler

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software is furnished to do so,
subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
~~~

</details>
