#set page(width: 595.2755737304688pt, height: 841.8897705078125pt, margin: 0pt, fill: none)
#set text(font: ("Libertinus Serif", "Noto Serif CJK SC", "STIX Two Math"), size: 11pt, lang: "zh", fallback: true)
#set list(indent: 0pt, body-indent: 0.55em)
#place(top + left, dx: 0pt, dy: 0pt, image("redacted.pdf", page: 4, width: 100%))
#place(top + left, dx: 70.86614227294922pt, dy: 100.01237487792969pt, block(width: 94.60099029541016pt, height: 12.713996887207031pt)[#set text(size: 13pt)
#set par(justify: false, leading: 0.65em)
* 1. 引言 *])
#place(top + left, dx: 70.86614227294922pt, dy: 129.04837036132812pt, block(width: 455.7434768676758pt, height: 134.03500366210938pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
组合——从较简单的部分组装复杂系统——是软件工程的一项基础原则\[1\]。传统上，组合是静态的：函数调用、模块导入和类继承在编译期解析，并在整个执行过程中保持不变。然而，现代软件日益需要动态组合，即组件在运行时被加载、卸载和重新配置。插件架构\[2\]与自演化智能体运行框架都要求系统能够安全地即时添加和移除功能，但当前实践仍诉诸粗粒度机制\[3\]，这些机制仅通过重启来重新配置，并丢弃运行时状态。尽管动态组合的实际重要性日益增长，但与静态组合已有的丰富形式化框架相比，其理论基础仍不完善。])
#place(top + left, dx: 70.86614227294922pt, dy: 288.3033752441406pt, block(width: 176.0109634399414pt, height: 10.758026123046875pt)[#set text(size: 11pt)
#set par(justify: false, leading: 0.65em)
* 1.1. 可组合性的维度 *])
#place(top + left, dx: 70.86614227294922pt, dy: 312.8993835449219pt, block(width: 455.55799102783203pt, height: 24.738983154296875pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
为刻画动态组合的需求，我们在组合已被充分研究的代数性质之外，识别出两个正交的维度：])
#place(top + left, dx: 87.36614227294922pt, dy: 346.9463806152344pt, block(width: 439.24341583251953pt, height: 120.44998168945312pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
- 时间可组合性关注时间维度：当移除一个组件时，该组件对共享环境所做的修改必须被完整且安全地撤销。这需要跟踪该组件执行的每一次资源分配、事件注册和状态变更，并保证在移除时有序回收它们。
- 空间可组合性关注空间维度：组件必须能够以结构化且可验证的方式声明、发现并解析彼此之间的依赖关系。这需要管理依赖拓扑，并响应依赖变化协调组件生命周期。])
#place(top + left, dx: 70.86614227294922pt, dy: 476.7813720703125pt, block(width: 455.74329376220703pt, height: 79.38702392578125pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
在静态场景中，时间可组合性归约为词法作用域（例如 RAII \[4\]、bracket 模式 \[5\]），空间可组合性归约为模块导入解析 \[6\]。在动态场景中，组件会在运行时到达和离开，这两个维度都变得显著更难：时间可组合性必须处理作用域不受词法边界限制的长生命周期、有状态效果；空间可组合性必须处理在执行期间出现、消失或改变身份的依赖关系。])
#place(top + left, dx: 70.86614227294922pt, dy: 581.3883666992188pt, block(width: 131.4939956665039pt, height: 10.75799560546875pt)[#set text(size: 11pt)
#set par(justify: false, leading: 0.65em)
* 1.2. 动机示例 *])
#place(top + left, dx: 70.86614227294922pt, dy: 623.7733764648438pt, block(width: 107.48101043701172pt, height: 10.967041015625pt)[#set text(size: 11pt)
#set par(justify: false, leading: 0.65em)
* 1.2.1. 插件系统 *])
#place(top + left, dx: 70.86614227294922pt, dy: 648.4353637695312pt, block(width: 453.5434036254883pt, height: 24.739013671875pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
插件系统是动态组合的典型实例。我们以 Visual Studio Code（VSCode）——使用最广泛的可扩展 IDE 之一——作为代表性示例。])
#place(top + left, dx: 70.86614227294922pt, dy: 682.559326171875pt, block(width: 453.5435256958008pt, height: 65.72503662109375pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
时间限制。VSCode 将所有扩展运行在一个称为扩展宿主（extension host）的共享进程中。尽管扩展可以动态安装，但该宿主未提供在运行时卸载单个扩展代码的机制。一旦某个扩展的 activate 函数已执行，禁用或卸载它就需要重启整个宿主，从而影响所有已加载的扩展。诸如主题、键位绑定和代码片段之类的纯声明式扩展不携带])
#pagebreak()
#set page(width: 595.2755737304688pt, height: 841.8897705078125pt, margin: 0pt, fill: none)
#set text(font: ("Libertinus Serif", "Noto Serif CJK SC", "STIX Two Math"), size: 11pt, lang: "zh", fallback: true)
#set list(indent: 0pt, body-indent: 0.55em)
#place(top + left, dx: 0pt, dy: 0pt, image("redacted.pdf", page: 5, width: 100%))
#place(top + left, dx: 70.86614227294922pt, dy: 84.66536712646484pt, block(width: 453.5434036254883pt, height: 79.38700103759766pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
代码，且可自由移除。然而，在按安装量排名的前 100 个扩展中，有 87
1
个包含可执行代码，因此在移除时需要此类重启。尽管 VSCode 提供了 deactivate 钩子，但它仅作为宿主进程终止期间的优雅关闭回调，因而无法实现实时移除。此外，该钩子将效果释放与效果创建（inactivate）分离，违反了关注点局部性，并使完整清理难以验证。])
#place(top + left, dx: 70.86614227294922pt, dy: 173.43734741210938pt, block(width: 455.7434768676758pt, height: 147.69699096679688pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
空间限制。VSCode 确实提供了 extensionDependencies 用于声明扩展之间的依赖关系，但它很少被使用：在安装量排名前 100 的扩展中，1
只有 7 个声明了对非内置扩展的 extensionDependencies。这种稀缺性反映了扩展 API 的形态：它暴露的是固定的、表层级的扩展点，例如命令、视图和语言功能。扩展通过这些扩展点向宿主作出贡献，而不是彼此依赖，因此扩展间依赖很少出现。此外，VSCode 的扩展间交互机制没有提供结构化契约：它通过 vscode.extensions.getExtension(...).exports 将扩展的功能暴露给其他扩展，但返回值是无类型的（默认为 any），因此依赖方无法依赖经过检查的接口。简言之，VSCode 引导扩展走向一组固定的、由宿主提供的扩展点，并且没有为扩展之间的相互依赖提供安全、结构化的方式。])
#place(top + left, dx: 70.86614227294922pt, dy: 330.5193786621094pt, block(width: 453.54334259033203pt, height: 24.738983154296875pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
这两个限制并非 VSCode 独有；它们普遍存在于各类插件系统中 \[2, 7\]，只是程度不同。])
#place(top + left, dx: 70.86614227294922pt, dy: 377.8323669433594pt, block(width: 182.22602081298828pt, height: 10.96697998046875pt)[#set text(size: 11pt)
#set par(justify: false, leading: 0.65em)
* 1.2.2. 自演化智能体运行框架 *])
#place(top + left, dx: 70.86614227294922pt, dy: 402.494384765625pt, block(width: 455.74329376220703pt, height: 106.71099853515625pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
现代 AI 智能体依赖运行时智能体框架（agent harness）\[8–10\]。这些系统可能组合多样化的工具套件 \[11\] 与执行环境，管理权限与沙箱，维护会话状态与持久化，提供上下文管理与记忆系统 \[12\]，编排子智能体与多智能体工作流 \[13\]，并对外暴露面向用户与自动化的接口。未来的框架可能在对请求进行持续服务的同时，生成并部署对自身组件的修改。模型合成的可复用工具为组件级自我修改提供了一个范围更窄的先导形态 \[14\]。每一次此类修改本身都是动态组合的一个实例。])
#place(top + left, dx: 70.86614227294922pt, dy: 518.59033203125pt, block(width: 455.7434768676758pt, height: 120.373046875pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
由于这些修改持续发生，且人类监督有限甚至完全缺失，动态可组合性变得不可或缺。若不具备时间可组合性，每次自我修改都会强制进行一次完全重启，从而丢弃进程内累积的全部状态；在如此高的频率下，累计的不可用时间将十分可观，进行中的任务也会被反复中断；更糟的是，一次有缺陷的自我修改可能使恢复所需的那个进程本身失效。若不具备空间可组合性，每个模块都必须自行检测其所依赖模块的出现、消失或标识变化并作出适配，而且只能以临时凑合的方式做到；更糟的是，朴素的代码替换策略可能悄无声息地破坏依赖方，或引入仅在重载时才会暴露的循环依赖。])
#place(top + left, dx: 70.86614227294922pt, dy: 661.537353515625pt, block(width: 195.1509780883789pt, height: 10.967041015625pt)[#set text(size: 11pt)
#set par(justify: false, leading: 0.65em)
* 1.2.3. 粗粒度变通方案 *])
#place(top + left, dx: 70.86614227294922pt, dy: 686.1993408203125pt, block(width: 453.54346466064453pt, height: 38.40106201171875pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
动态可组合性所受的正式关注有限，原因之一是操作系统与容器编排器已经提供了一种粗粒度的替代方案。操作系统以进程为粒度提供了时间可组合性；容器编排器])
#place(top + left, dx: 79.86614227294922pt, dy: 748.6189575195312pt, block(width: 291.16800689697266pt, height: 10.76043701171875pt)[#set text(size: 9pt)
#set par(justify: true, leading: 0.65em)
1 数据于 2026 年 6 月 9 日从 Visual Studio Code 市场检索获得。])
#pagebreak()
#set page(width: 595.2755737304688pt, height: 841.8897705078125pt, margin: 0pt, fill: none)
#set text(font: ("Libertinus Serif", "Noto Serif CJK SC", "STIX Two Math"), size: 11pt, lang: "zh", fallback: true)
#set list(indent: 0pt, body-indent: 0.55em)
#place(top + left, dx: 0pt, dy: 0pt, image("redacted.pdf", page: 29, width: 100%))
#place(top + left, dx: 70.86614227294922pt, dy: 84.66536712646484pt, block(width: 453.54346466064453pt, height: 24.738990783691406pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
不提供任何内容，这是仅消费或仅注册其他组件的组件的常见情形。])
#place(top + left, dx: 70.86614227294922pt, dy: 118.78939056396484pt, block(width: 454.36829376220703pt, height: 79.38700103759766pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
在运行系统中被实例化的组件会随时间被激活和去激活，因此它具有生命周期状态，而转移则将其从一个生命周期状态移动到另一个生命周期状态：一次激活会执行 ，并在上下文上累积副作用；一次去激活会应用累加器以恢复上下文。在其最简单的形式中，生命周期即图 1 的两状态模型，第 4.2 节给出了其规则；第 4.3 节在引入每种控制流特性时对其加以细化。])
#place(top + left, dx: 279.7155456542969pt, dy: 209.64637756347656pt, block(width: 35.844512939453125pt, height: 24.61151123046875pt)[#set text(size: 8.5pt)
#set par(justify: true, leading: 0.65em)
L-Unload
L-Reload])
#place(top + left, dx: 220.93280029296875pt, dy: 244.69935607910156pt, block(width: 153.41006469726562pt, height: 10.069992065429688pt)[#set text(size: 10pt)
#set par(justify: false, leading: 0.65em)
图 1 | 基础组件生命周期])
#place(top + left, dx: 70.86614227294922pt, dy: 264.4353942871094pt, block(width: 453.5435256958008pt, height: 52.062957763671875pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
纤程。一个组件可以被多次实例化，每个实例化都带有自己的生命周期状态。我们将这样的实例化称为纤程。纤程记录产生它的组件、它被实例化时所处的纤程、它提供的协效应，以及它在其生命周期中所处的位置。])
#place(top + left, dx: 70.86614227294922pt, dy: 329.806396484375pt, block(width: 453.5432815551758pt, height: 24.81597900390625pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
定义 44。固定一个纤程名称集合。实例化组件 的纤程是一个元组 ，其中])
#place(top + left, dx: 87.36614227294922pt, dy: 357.2073669433594pt, block(width: 437.04334259033203pt, height: 151.08499145507812pt)[#set text(size: 11pt)
#set par(justify: false, leading: 0.65em)
• ， ，和 分别是定义 43 中的协效应规范、提供项和效应函数；
• 是父纤程，即当前纤程被实例化时所处的纤程，或根标记 ；
• 是纤程自身的协效应表（定义 22），在它激活前为空，并在其效应运行时由这些效应写入；
• 是退役标志，在新建纤程中为 ，并且在编排器已使该纤程退役后为 ；
• 是生命周期状态，在第 4.2 节的两状态模型中为 ，其中 是累加器， 是已提交视图。])
#place(top + left, dx: 70.86614227294922pt, dy: 521.6773681640625pt, block(width: 453.54334259033203pt, height: 52.06298828125pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
已提交视图将每个纤维声明的每个键发送给在转换提交时提供该键的纤维名称。第 4.3 节用进行中的转换所需的扩展替换 ；定义 44 的其余部分对二者只给出一次，只是 在每个第 4.3 节层引入的更丰富效应类型上读取。])
#place(top + left, dx: 70.86614227294922pt, dy: 583.1253662109375pt, block(width: 453.5432815551758pt, height: 24.739013671875pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
注册表。状态在其名称下保存其纤维，纤维的身份与第 3.2 节的余效应上下文均从该安排中读出。])
#place(top + left, dx: 70.86614227294922pt, dy: 621.17236328125pt, block(width: 453.54334259033203pt, height: 124.81658935546875pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
定义 45。记 为 上的纤维集合。状态携带一个注册表——一个有限部分函数，其父指针构成以 为根的树，连同 中没有任何纤维名称的其他内容。我们记 为 ，并在状态明确时通过用 作下标来缩写 的字段，因此 是定义 44 的字段以及 携带的累加器和已提交视图；、 和 分别是与 在一个字段、一个纤维以及一个纤维的存在上不同的状态。])
#pagebreak()
#set page(width: 595.2755737304688pt, height: 841.8897705078125pt, margin: 0pt, fill: none)
#set text(font: ("Libertinus Serif", "Noto Serif CJK SC", "STIX Two Math"), size: 11pt, lang: "zh", fallback: true)
#set list(indent: 0pt, body-indent: 0.55em)
#place(top + left, dx: 0pt, dy: 0pt, image("redacted.pdf", page: 40, width: 100%))
#place(top + left, dx: 94.12252044677734pt, dy: 90.65937805175781pt, block(width: 18.580001831054688pt, height: 9.779998779296875pt)[#set text(size: 9pt)
#set par(justify: false, leading: 0.65em)
规则])
#place(top + left, dx: 410.0630798339844pt, dy: 90.65937805175781pt, block(width: 91.08999633789062pt, height: 9.779998779296875pt)[#set text(size: 10pt)
#set par(justify: false, leading: 0.65em)
控制字段被编辑])
#place(top + left, dx: 94.12252044677734pt, dy: 109.54334259033203pt, block(width: 275.40311431884766pt, height: 148.39202117919922pt)[#set text(size: 10pt)
#set par(justify: true, leading: 0.65em)
O-Insert 未定义
O-Retire 无约束 不变
O-Remove 未定义
L-Begin
L-Iter
L-Finish
L-Divert
或
L-Raise
L-Leave
L-Unload])
#place(top + left, dx: 99.60579681396484pt, dy: 270.785400390625pt, block(width: 398.06400299072266pt, height: 10.07000732421875pt)[#set text(size: 10pt)
#set par(justify: false, leading: 0.65em)
表 1 | 各规则作为对其作用的纤维的写入，其中 是在 处应用的该规则。])
#place(top + left, dx: 70.86614227294922pt, dy: 294.5213928222656pt, block(width: 428.5374221801758pt, height: 24.738983154296875pt)[#set text(size: 10.5pt)
#set par(justify: true, leading: 0.65em)
引理 54。将表 1 与定义 48 结合阅读，对于每一步 以及在 处存在的所有纤维：])
#place(top + left, dx: 87.36614227294922pt, dy: 321.8453674316406pt, block(width: 8.25pt, height: 11.076995849609375pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
1.])
#place(top + left, dx: 87.36614227294922pt, dy: 321.8453674316406pt, block(width: 398.4484634399414pt, height: 38.4010009765625pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
仅在步骤 作用于 处，该写入位于 内；
仅在 处产生并仅在 处消失，因此])
#place(top + left, dx: 87.36614227294922pt, dy: 349.16937255859375pt, block(width: 411.34842681884766pt, height: 38.4010009765625pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
在 的一个片段内对 是常量；])
#place(top + left, dx: 332.0625pt, dy: 376.4933776855469pt, block(width: 38.5478515625pt, height: 11.076995849609375pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
，以及])
#place(top + left, dx: 87.36614227294922pt, dy: 390.1553649902344pt, block(width: 439.2433547973633pt, height: 38.4010009765625pt)[#set text(size: 9.5pt)
#set par(justify: true, leading: 0.65em)
；
5.
、 、 与 随 的进入而产生，且不再被写入，并且 是单调的，仅在 处且仅由 O-Retire 写入。])
#place(top + left, dx: 70.86614227294922pt, dy: 434.3643798828125pt, block(width: 453.54334259033203pt, height: 38.477996826171875pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
证明。设步骤 \_\_\_\_ 在 \_\_\_\_ 处应用。由定义 53，它分解为 \_\_\_\_，其中 \_\_\_\_ 写入表 1 第五列所指名的字段且不写入其他字段，而 \_\_\_\_ 是 \_\_\_\_，即 \_\_\_\_ 的某次迭代的一次应用，或累加器。])
#place(top + left, dx: 70.86614227294922pt, dy: 461.765380859375pt, block(width: 455.7433547973633pt, height: 93.04901123046875pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
，它是由那些迭代所得逆复合而成的。由定义 48，这三者各自都局限于 \_\_\_\_，因此 \_\_\_\_ 不写入在 \_\_\_\_ 处存在的纤程的任何字段，但写入 \_\_\_\_，连同注册所添加的条目以及其逆所写入的 \_\_\_\_。因此这两部分划分了写入，而每个子句都是该划分在一个字段上的读取。对第二列和第三列的一种解读被使用两次：\_\_\_\_ 是唯一不携带已提交视图的生命周期状态，L-Begin 是唯一离开它的规则，L-Unload 是唯一进入它的规则，而其他每一行都将其前提的 \_\_\_\_ 原样带入其结论。])
#place(top + left, dx: 70.86614227294922pt, dy: 564.1993408203125pt, block(width: 453.54334259033203pt, height: 24.739013671875pt)[#set text(size: 11pt)
#set par(justify: false, leading: 0.65em)
（1）一个 \_\_\_\_ 不写入任何表，第五列未命名任何表，而一个 \_\_\_\_ 对当前存在的 \_\_\_\_ 不写入 \_\_\_\_。因此 \_\_\_\_ 只能在 \_\_\_\_ 处移动，且只能在 \_\_\_\_ 内部移动。])
#place(top + left, dx: 70.86614227294922pt, dy: 598.3233642578125pt, block(width: 455.74329376220703pt, height: 52.06298828125pt)[#set text(size: 10.5pt)
#set par(justify: false, leading: 0.65em)
（2）\_\_\_\_ 是 \_\_\_\_ 的组成部分，只有 \_\_\_\_ 会写入它，且只在步骤所作用的纤程处写入；因此按上述解读，\_\_\_\_ 在 \_\_\_\_ 的一次 L-Begin 处产生，并在 \_\_\_\_ 的一次 L-Unload 处终止。\_\_\_\_ 的一个片段是使 \_\_\_\_ 成立的区间，因而也是 \_\_\_\_ 始终有定义的区间，所以这两条规则都不落在其内部。])
#place(top + left, dx: 70.86614227294922pt, dy: 659.7713623046875pt, block(width: 453.54334259033203pt, height: 24.739013671875pt)[#set text(size: 10.5pt)
#set par(justify: false, leading: 0.65em)
（3）第四列：累加器仅出现在 L-Unload 处；其他规则取一个前向映射 \_\_\_\_ 或 \_\_\_\_，而没有任何 \_\_\_\_ 对状态应用映射。])
#place(top + left, dx: 70.86614227294922pt, dy: 693.8953247070312pt, block(width: 453.54322052001953pt, height: 38.40106201171875pt)[#set text(size: 11pt)
#set par(justify: false, leading: 0.65em)
（4）\_\_\_\_ 是 \_\_\_\_，且按上述解读，L-Begin 与 L-Unload 是仅有的两条规则，其前提与结论在 \_\_\_\_ 是否为 \_\_\_\_ 上不同。作用于某个 \_\_\_\_ 的步骤不写入 \_\_\_\_，而注册所添加的条目位于一个在 \_\_\_\_ 处不存在的名称处。])
#pagebreak()
#set page(width: 595.2755737304688pt, height: 841.8897705078125pt, margin: 0pt, fill: none)
#set text(font: ("Libertinus Serif", "Noto Serif CJK SC", "STIX Two Math"), size: 11pt, lang: "zh", fallback: true)
#set list(indent: 0pt, body-indent: 0.55em)
#place(top + left, dx: 0pt, dy: 0pt, image("redacted.pdf", page: 48, width: 100%))
#place(top + left, dx: 87.36614227294922pt, dy: 84.66536712646484pt, block(width: 157.20963287353516pt, height: 11.077003479003906pt)[#set text(size: 11pt)
#set par(justify: false, leading: 0.65em)
• 与 \_\_\_\_])
#place(top + left, dx: 99.02613830566406pt, dy: 84.66536712646484pt, block(width: 425.38328552246094pt, height: 24.738990783691406pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
：L-Iter、L-Finish 和 L-Raise 中由 \_\_\_\_ 的值])
#place(top + left, dx: 87.36614227294922pt, dy: 98.32735443115234pt, block(width: 175.64362335205078pt, height: 24.738990783691406pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
所选择的那一个适用；
• 与 \_\_\_\_])
#place(top + left, dx: 87.36614227294922pt, dy: 111.98934173583984pt, block(width: 439.05799102783203pt, height: 38.401039123535156pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
\_\_\_\_ 引发，否则 L-Divert 引发，使该次迭代落地而不是中止它；])
#place(top + left, dx: 310.8155212402344pt, dy: 111.98934173583984pt, block(width: 92.59255981445312pt, height: 11.077003479003906pt)[#set text(size: 9.5pt)
#set par(justify: true, leading: 0.65em)
：L-Raise 适用，如果])
#place(top + left, dx: 70.86614227294922pt, dy: 139.31338500976562pt, block(width: 453.5432815551758pt, height: 134.22927856445312pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
：L-Leave 适用。
设没有纤维属于这些类型中的任何一种，从而留下某个
具有
，此时 L-Unload 适用于
且构造停止；或者存在
和
，其中第二个隶属关系是定理 63(3) 在
所处的回合处的结论，因此
。此外])
#place(top + left, dx: 122.09622192382812pt, dy: 152.97537231445312pt, block(width: 402.3132629394531pt, height: 25.243927001953125pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
。按如下方式构造
：给定
在
中，要么])
#place(top + left, dx: 505.7864685058594pt, dy: 182.31564331054688pt, block(width: 18.623016357421875pt, height: 11.076995849609375pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
且])
#place(top + left, dx: 146.47195434570312pt, dy: 197.48910522460938pt, block(width: 85.08500671386719pt, height: 11.076995849609375pt)[#set text(size: 10.5pt)
#set par(justify: true, leading: 0.65em)
。在后一种情况下])
#place(top + left, dx: 70.86614227294922pt, dy: 262.4656677246094pt, block(width: 453.5432815551758pt, height: 67.34201049804688pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
：一个
纤维位于定义
的并集之外，因此
在
处未被提供，或由
之外的另一个纤维提供。若
在
或
中，则它随后会属于被排除的四种类型之一，所以它在
中，且构造
继续。这些
是
递增的，因此由无环性互不相同，并且
是有限的，所以该
构造停止。])
#place(top + left, dx: 70.86614227294922pt, dy: 339.1156921386719pt, block(width: 176.8689956665039pt, height: 11.15399169921875pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
终止性。两个断言界定了
。])
#place(top + left, dx: 70.86614227294922pt, dy: 359.6546630859375pt, block(width: 189.29007720947266pt, height: 11.076995849609375pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
（A）在一个极大区间上，在该区间内])
#place(top + left, dx: 70.86614227294922pt, dy: 359.6546630859375pt, block(width: 455.74329376220703pt, height: 79.38702392578125pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
保持为常值于
，至多
个步骤作用于
。
阅读表 1 的
列，从
与
出发，该纤维执行一次 L-Leave 和
一次 L-Unload，然后（若
）执行一次 L-Begin 和至多
次 landing，再加上第二次
L-Unload，其中最后一次 landing 是 L-Raise；从
对抗一个
出发，它执行一次 L-Divert 以代替 L-Leave，而从任何其他状态出发则执行该序列的一个后缀。区间内不再有
L-Divert 或 L-Leave，L-Begin 所写入的
是])
#place(top + left, dx: 70.86614227294922pt, dy: 427.9646911621094pt, block(width: 455.74329376220703pt, height: 24.738983154296875pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
本身，
并且在
处、在具有
的
处，以及在
处根本没有任何规则适用。])
#place(top + left, dx: 70.86614227294922pt, dy: 462.08868408203125pt, block(width: 28.769790649414062pt, height: 11.076995849609375pt)[#set text(size: 7pt)
#set par(justify: true, leading: 0.65em)
（B）如果])
#place(top + left, dx: 70.86614227294922pt, dy: 462.08868408203125pt, block(width: 453.54334259033203pt, height: 65.7249755859375pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
且步骤
作用于
，那么要么
，要么步骤
写入
。根据
定义 46，
的值是
以及
的键的提供者之表的函数；一个提供者满足
并因此满足
，而根据引理 54(1)，表仅在一个作用于其自身纤维的步骤处发生变化。无环性在第一种情况下给出
，而
引理 54(5) 的单调性允许第二种情况在每个纤维处至多发生一次。])
#place(top + left, dx: 70.86614227294922pt, dy: 537.1986694335938pt, block(width: 455.74329376220703pt, height: 120.1339111328125pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
由 (A)，区间计数以
为上界，且由 (B)，
的每一轮要么消耗严格
低于
的纤维的一步，要么是
所提供的那一轮，因此
。由于
是无环的且
有限，递归
是良基的，并定义了
，且
；因此
有限且
。
由 (1)，不能扩展的序列是静止的。])
#place(top + left, dx: 70.86614227294922pt, dy: 674.0175170898438pt, block(width: 453.5435256958008pt, height: 79.3870849609375pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
的有限性是假设而非推导得到的，且关于组件
的一个条件即可给出它。宿主所持有的组件是在任何运行发生之前给定的有限多个程序，因此，如果没有组件能够（无论多么间接地）注册这样一个组件的纤维——该组件注册了自身的某个纤维——那么这些注册关系形成一棵深度有界的树，而
限制了它的
分支。该假设所排除的是无界地注册自身实例的组件。])