#set page(width: 595.2755737304688pt, height: 841.8897705078125pt, margin: 0pt, fill: none)
#set text(font: ("Libertinus Serif", "Noto Serif CJK SC", "STIX Two Math"), size: 11pt, lang: "zh", fallback: true)
#set list(indent: 0pt, body-indent: 0.55em)
#place(top + left, dx: 0pt, dy: 0pt, image("redacted.pdf", page: 4, width: 100%))
#place(top + left, dx: 70.86614227294922pt, dy: 100.01237487792969pt, block(width: 94.60099029541016pt, height: 12.713996887207031pt)[#set text(size: 13pt)
#set par(justify: false, leading: 0.65em)
* 1. 引言 *])
#place(top + left, dx: 70.86614227294922pt, dy: 129.04837036132812pt, block(width: 458.4934768676758pt, height: 134.03500366210938pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
组合——从更简单的部件组装复杂系统——是软件工程的一项基础原则 \[1\]。传统上，组合是静态的：函数调用、模块导入和类继承在编译时解析，并在整个执行过程中保持不变。然而，现代软件日益需要动态组合，即组件在运行时被加载、卸载和重新配置。插件架构 \[2\] 和自演化智能体运行框架都要求系统能够安全地动态添加和移除功能，但当前实践却退而采用粗粒度机制 \[3\]，这些机制仅通过重启来重新配置，并丢弃运行时状态。尽管动态组合的实际重要性日益增长，但与静态组合可用的丰富形式化框架相比，其理论基础仍然发展不足。])
#place(top + left, dx: 70.86614227294922pt, dy: 288.3033752441406pt, block(width: 176.0109634399414pt, height: 10.758026123046875pt)[#set text(size: 11pt)
#set par(justify: false, leading: 0.65em)
* 1.1. 可组合性的维度 *])
#place(top + left, dx: 70.86614227294922pt, dy: 312.8993835449219pt, block(width: 455.55799102783203pt, height: 24.738983154296875pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
为了刻画动态组合的需求，我们在组合已被充分研究的代数方面之外，识别出两个正交维度：])
#place(top + left, dx: 87.36614227294922pt, dy: 346.9463806152344pt, block(width: 441.99341583251953pt, height: 65.802001953125pt)[#set text(size: 11pt)
#set par(justify: false, leading: 0.65em)
• 时间可组合性处理时间维度：当组件被移除时，该组件对共享环境所做的修改必须被完整且安全地撤销。这需要跟踪组件执行的每一次资源分配、事件注册和状态变更，并保证在移除时有序回收它们。])
#place(top + left, dx: 87.36614227294922pt, dy: 415.2563781738281pt, block(width: 439.7934036254883pt, height: 52.139984130859375pt)[#set text(size: 11pt)
#set par(justify: false, leading: 0.65em)
• 空间可组合性处理空间维度：组件必须能够以结构化且可验证的方式声明、发现并解析彼此之间的依赖关系。这需要管理依赖拓扑，并响应依赖变化来协调组件生命周期。])
#place(top + left, dx: 70.86614227294922pt, dy: 476.7813720703125pt, block(width: 458.49329376220703pt, height: 79.38702392578125pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
在静态环境中，时间可组合性归结为词法作用域（例如 RAII \[4\]、括号模式 \[5\]），空间可组合性归结为模块导入解析 \[6\]。在动态环境中，组件会在运行时到达和离开，这两个维度都变得显著更难：时间可组合性必须处理生命周期长、有状态且作用域不受词法边界约束的效应；空间可组合性必须处理在执行期间出现、消失或改变标识的依赖。])
#place(top + left, dx: 70.86614227294922pt, dy: 581.3883666992188pt, block(width: 131.4939956665039pt, height: 10.75799560546875pt)[#set text(size: 11pt)
#set par(justify: false, leading: 0.65em)
* 1.2. 动机示例 *])
#place(top + left, dx: 70.86614227294922pt, dy: 623.7733764648438pt, block(width: 107.48101043701172pt, height: 10.967041015625pt)[#set text(size: 11pt)
#set par(justify: false, leading: 0.65em)
* 1.2.1. 插件系统 *])
#place(top + left, dx: 70.86614227294922pt, dy: 648.4353637695312pt, block(width: 456.2934036254883pt, height: 24.739013671875pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
插件系统是动态组合的一个典型实例。我们以 Visual Studio Code（VSCode）作为代表性示例，它是最广泛使用的可扩展 IDE 之一。])
#place(top + left, dx: 70.86614227294922pt, dy: 682.559326171875pt, block(width: 456.2935256958008pt, height: 65.72503662109375pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
时间层面的局限。VSCode 将所有扩展运行在一个称为扩展宿主的共享进程中。尽管扩展可以动态安装，但该宿主不提供在运行时卸载单个扩展代码的机制。一旦扩展的 activate 函数执行完毕，禁用或卸载它就需要重启整个宿主，从而影响所有已加载的扩展。纯声明式扩展（如主题、键位绑定和代码片段）不包含任何])
#pagebreak()
#set page(width: 595.2755737304688pt, height: 841.8897705078125pt, margin: 0pt, fill: none)
#set text(font: ("Libertinus Serif", "Noto Serif CJK SC", "STIX Two Math"), size: 11pt, lang: "zh", fallback: true)
#set list(indent: 0pt, body-indent: 0.55em)
#place(top + left, dx: 0pt, dy: 0pt, image("redacted.pdf", page: 5, width: 100%))
#place(top + left, dx: 70.86614227294922pt, dy: 84.66536712646484pt, block(width: 456.2934036254883pt, height: 11.077003479003906pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
代码，因此可以自由移除。然而，在按安装量排名的前 100 个扩展中，有 87])
#place(top + left, dx: 70.86614227294922pt, dy: 98.32735443115234pt, block(width: 456.2934036254883pt, height: 65.72501373291016pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
个包含可执行代码，因此在移除时需要此类重启。尽管 VSCode 提供了 deactivate 钩子，但它仅在宿主进程终止期间充当优雅关闭回调，因此无法实现实时移除。此外，该钩子将效应处置与效应创建（在 activate 中）分离，违反了关注点局部性，并使完整清理难以验证。])
#place(top + left, dx: 70.86614227294922pt, dy: 173.43734741210938pt, block(width: 458.4933547973633pt, height: 24.739044189453125pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
空间限制。VSCode 确实提供了 extensionDependencies，用于声明扩展之间的依赖关系，但这一机制很少被使用：在按安装量排名前 100 的扩展中，])
#place(top + left, dx: 70.86614227294922pt, dy: 200.76138305664062pt, block(width: 458.4934768676758pt, height: 120.37295532226562pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
仅有 7 个对非内置扩展声明了 extensionDependencies。这种稀缺性反映了扩展 API 的形态：它暴露的是固定的、表层级的扩展点，例如命令、视图和语言特性。扩展通过这些扩展点向宿主提供功能，而不是彼此依赖，因此扩展之间的依赖很少出现。此外，VSCode 的扩展间交互机制不提供任何结构性契约：它通过 vscode.extensions.getExtension(...).exports 将某个扩展的功能暴露给其他扩展，但返回的值是无类型的（默认为 any），因此依赖方无法依赖经过检查的接口。简言之，VSCode 将扩展引导向一组固定的、由宿主提供的扩展点，并且不为扩展之间相互依赖提供安全、结构化的方式。])
#place(top + left, dx: 70.86614227294922pt, dy: 330.5193786621094pt, block(width: 456.2932815551758pt, height: 24.738983154296875pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
这两个限制并非 VSCode 独有；它们普遍存在于各类插件系统中 \[2, 7\]，只是程度不同。])
#place(top + left, dx: 70.86614227294922pt, dy: 377.8323669433594pt, block(width: 182.22602081298828pt, height: 10.96697998046875pt)[#set text(size: 11pt)
#set par(justify: false, leading: 0.65em)
* 1.2.2. 自演化智能体运行框架 *])
#place(top + left, dx: 70.86614227294922pt, dy: 402.494384765625pt, block(width: 458.49329376220703pt, height: 106.71099853515625pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
现代 AI 智能体依赖运行时智能体执行框架（agent harness）\[8–10\]。这些系统可以组合多样化的工具套件 \[11\] 与执行环境，治理权限与沙箱，维护会话状态与持久化，提供上下文管理与记忆系统 \[12\]，编排子智能体与多智能体工作流 \[13\]，并对外提供面向用户与自动化的接口。未来的执行框架或许能够生成并部署对自身组件的修改，同时持续处理请求。模型合成的可复用工具为组件级自我修改提供了一种范围更窄的前身 \[14\]。每一次这样的修改本身都是动态组合的一个实例。])
#place(top + left, dx: 70.86614227294922pt, dy: 518.59033203125pt, block(width: 458.4934768676758pt, height: 120.373046875pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
由于这些修改持续发生且人类监督有限甚至没有，动态可组合性变得不可或缺。没有时间可组合性，每次自我修改都会强制进行完全重启，从而丢弃所有进程本地累积状态；在如此频繁的情况下，累积不可用时间会变得相当可观，进行中的任务也会反复受到干扰；更糟的是，一次错误的自我修改可能使恢复所需的那个进程本身失效。没有空间可组合性，每个模块都必须自行检测并适应其所依赖模块的出现、消失或身份变化，而且只能通过临时手段做到这一点；更糟的是，朴素的代码替换策略可能悄然破坏依赖方，或引入循环依赖，而这些循环依赖只在重载时才会显现。])
#place(top + left, dx: 70.86614227294922pt, dy: 661.537353515625pt, block(width: 195.1509780883789pt, height: 10.967041015625pt)[#set text(size: 11pt)
#set par(justify: false, leading: 0.65em)
* 1.2.3. 粗粒度变通方案 *])
#place(top + left, dx: 70.86614227294922pt, dy: 686.1993408203125pt, block(width: 456.2934036254883pt, height: 38.40106201171875pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
动态可组合性受到有限的形式化关注的一个原因是，操作系统和容器编排器已经提供了一种粗粒度的替代方案。操作系统在进程粒度上提供时间可组合性；容器编排器])
#place(top + left, dx: 79.86614227294922pt, dy: 748.6189575195312pt, block(width: 291.16800689697266pt, height: 10.76043701171875pt)[#set text(size: 9pt)
#set par(justify: true, leading: 0.65em)
1数据于 2026 年 6 月 9 日从 Visual Studio Code Marketplace 检索得到。])
#pagebreak()
#set page(width: 595.2755737304688pt, height: 841.8897705078125pt, margin: 0pt, fill: none)
#set text(font: ("Libertinus Serif", "Noto Serif CJK SC", "STIX Two Math"), size: 11pt, lang: "zh", fallback: true)
#set list(indent: 0pt, body-indent: 0.55em)
#place(top + left, dx: 0pt, dy: 0pt, image("redacted.pdf", page: 29, width: 100%))
#place(top + left, dx: 70.86614227294922pt, dy: 84.66536712646484pt, block(width: 456.29346466064453pt, height: 24.738990783691406pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
不提供任何内容，这是仅消费其他组件或注册其他组件的组件的常见情形。])
#place(top + left, dx: 70.86614227294922pt, dy: 118.78939056396484pt, block(width: 457.11829376220703pt, height: 79.38700103759766pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
一个在运行系统中被实例化的组件会随时间被激活和停用，因此它带有生命周期状态，而转换就是将其从一个生命周期状态移动到另一个状态：激活会执行，并在上下文上累积副作用；停用则应用累加器以恢复上下文。在其最简单形式中，生命周期是图 1 的两状态模型，第 4.2 节给出了其规则；第 4.3 节在接纳每个控制流特性时对其进行细化。])
#place(top + left, dx: 279.7155456542969pt, dy: 209.64637756347656pt, block(width: 35.844512939453125pt, height: 8.55950927734375pt)[#set text(size: 8.5pt)
#set par(justify: true, leading: 0.65em)
L-Unload])
#place(top + left, dx: 280.5570373535156pt, dy: 225.69837951660156pt, block(width: 34.1614990234375pt, height: 8.55950927734375pt)[#set text(size: 8.5pt)
#set par(justify: true, leading: 0.65em)
L-Reload])
#place(top + left, dx: 220.93280029296875pt, dy: 244.69935607910156pt, block(width: 153.41006469726562pt, height: 10.069992065429688pt)[#set text(size: 10pt)
#set par(justify: false, leading: 0.65em)
图 1 | 基础组件生命周期])
#place(top + left, dx: 70.86614227294922pt, dy: 264.4353942871094pt, block(width: 456.2935256958008pt, height: 52.062957763671875pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
纤程。一个组件可以被多次实例化，每个实例化都带有自己的生命周期状态。我们将这样的实例化称为纤程。纤程记录产生它的组件、它在哪个纤程下被实例化、它提供的余效应，以及它处于生命周期的哪个位置。])
#place(top + left, dx: 70.86614227294922pt, dy: 329.806396484375pt, block(width: 456.2932815551758pt, height: 24.81597900390625pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
定义 44。固定一个纤程名称的集合。一个实例化组件……的纤程是一个元组……，其中])
#place(top + left, dx: 87.36614227294922pt, dy: 357.2073669433594pt, block(width: 439.79334259033203pt, height: 11.076995849609375pt)[#set text(size: 11pt)
#set par(justify: false, leading: 0.65em)
• 、 和 是……的余效应规范、提供和效应函数])
#place(top + left, dx: 99.02613830566406pt, dy: 370.869384765625pt, block(width: 65.64801025390625pt, height: 11.076995849609375pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
定义 43；])
#place(top + left, dx: 87.36614227294922pt, dy: 384.4543762207031pt, block(width: 439.7932815551758pt, height: 24.816009521484375pt)[#set text(size: 11pt)
#set par(justify: false, leading: 0.65em)
• 是父纤程，即此纤程被实例化时所处的纤程，或根标记；])
#place(top + left, dx: 87.36614227294922pt, dy: 411.8553771972656pt, block(width: 439.7932815551758pt, height: 24.738983154296875pt)[#set text(size: 11pt)
#set par(justify: false, leading: 0.65em)
• 是该纤程自身的余效应表（定义 22），在它激活前为空，并在其效应运行时由这些效应写入；])
#place(top + left, dx: 87.36614227294922pt, dy: 439.1023864746094pt, block(width: 439.7932815551758pt, height: 24.81597900390625pt)[#set text(size: 10.5pt)
#set par(justify: false, leading: 0.65em)
• 是退役标志，在新纤程中为……，一旦编排器已退役该纤程则为……；])
#place(top + left, dx: 87.36614227294922pt, dy: 466.4263916015625pt, block(width: 353.40531158447266pt, height: 11.15399169921875pt)[#set text(size: 11pt)
#set par(justify: false, leading: 0.65em)
• 是生命周期状态，在 4.2 节的两状态模型中为……])
#place(top + left, dx: 99.02613830566406pt, dy: 497.13836669921875pt, block(width: 337.4274444580078pt, height: 11.15399169921875pt)[#set text(size: 10.5pt)
#set par(justify: true, leading: 0.65em)
其中……是累加器，……是提交视图。])
#place(top + left, dx: 70.86614227294922pt, dy: 521.6773681640625pt, block(width: 456.29334259033203pt, height: 52.06298828125pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
提交视图……将纤程声明的每个键发送到在转换提交时提供该键的纤程名称。4.3 节用进行中的转换所需的扩展替换……；定义 44 的其余部分对二者只给出一次，只是……按 4.3 节每一层引入的更丰富的效应类型来读取。])
#place(top + left, dx: 70.86614227294922pt, dy: 583.1253662109375pt, block(width: 456.2932815551758pt, height: 24.739013671875pt)[#set text(size: 10.5pt)
#set par(justify: true, leading: 0.65em)
注册表。状态按名称保存其纤程，而纤程的身份以及 3.2 节的余效应上下文都从这一安排中读出。])
#place(top + left, dx: 70.86614227294922pt, dy: 621.17236328125pt, block(width: 389.1992874145508pt, height: 11.15399169921875pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
定义 45。记……为在……上的纤程集合。一个状态……携带一个注册表])
#place(top + left, dx: 70.86614227294922pt, dy: 666.47216796875pt, block(width: 456.29334259033203pt, height: 52.19281005859375pt)[#set text(size: 10.5pt)
#set par(justify: true, leading: 0.65em)
一个有限部分函数，其父指针构成以……为根的树，并连同……中未被任何纤程的……命名的其余内容。我们将……记为……，并在状态明确时通过添加下标……来缩写……的字段，因此……是定义 44 的字段，而……是……所携带的累加器和提交视图；……，])
#place(top + left, dx: 70.86614227294922pt, dy: 721.2499389648438pt, block(width: 456.2932815551758pt, height: 24.739013671875pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
，并且 分别是与 在一个字段、一个纤维以及一个纤维的存在性上不同的状态。])
#pagebreak()
#set page(width: 595.2755737304688pt, height: 841.8897705078125pt, margin: 0pt, fill: none)
#set text(font: ("Libertinus Serif", "Noto Serif CJK SC", "STIX Two Math"), size: 11pt, lang: "zh", fallback: true)
#set list(indent: 0pt, body-indent: 0.55em)
#place(top + left, dx: 0pt, dy: 0pt, image("redacted.pdf", page: 40, width: 100%))
#place(top + left, dx: 94.12252044677734pt, dy: 90.65937805175781pt, block(width: 407.03055572509766pt, height: 9.779998779296875pt)[#set text(size: 9.5pt)
#set par(justify: false, leading: 0.65em)
规则
控制字段 已编辑])
#place(top + left, dx: 94.12252044677734pt, dy: 109.54334259033203pt, block(width: 194.74332427978516pt, height: 73.79204559326172pt)[#set text(size: 10pt)
#set par(justify: true, leading: 0.65em)
O-Insert 未定义
O-Retire 无约束 不变
O-Remove
未定义
L-Begin
L-Iter])
#place(top + left, dx: 94.12252044677734pt, dy: 188.1853790283203pt, block(width: 277.90311431884766pt, height: 69.74998474121094pt)[#set text(size: 10pt)
#set par(justify: true, leading: 0.65em)
L-Finish
L-Divert
或
L-Raise
L-Leave
L-Unload])
#place(top + left, dx: 99.60579681396484pt, dy: 270.785400390625pt, block(width: 398.06400299072266pt, height: 10.07000732421875pt)[#set text(size: 10pt)
#set par(justify: false, leading: 0.65em)
表 1 | 各规则作为对其作用的纤维的写入，其中 是在 处应用的该规则。])
#place(top + left, dx: 70.86614227294922pt, dy: 294.5213928222656pt, block(width: 431.2874221801758pt, height: 24.738983154296875pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
引理54. 将表1与定义48结合阅读可知，对于每一步以及所有存在于 处的纤维：])
#place(top + left, dx: 87.36614227294922pt, dy: 321.8453674316406pt, block(width: 326.56861114501953pt, height: 11.076995849609375pt)[#set text(size: 11pt)
#set par(justify: false, leading: 0.65em)
1. 仅当步骤作用于 时，写入才位于 内；])
#place(top + left, dx: 87.36614227294922pt, dy: 335.50738525390625pt, block(width: 401.1984634399414pt, height: 11.076995849609375pt)[#set text(size: 11pt)
#set par(justify: false, leading: 0.65em)
2. 仅在 处产生，并仅在 处消失])
#place(top + left, dx: 161.35214233398438pt, dy: 349.16937255859375pt, block(width: 201.2471923828125pt, height: 11.076995849609375pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
，因此在 的一个片段中， 对 保持不变；])
#place(top + left, dx: 87.36614227294922pt, dy: 362.8313903808594pt, block(width: 411.34842681884766pt, height: 11.076995849609375pt)[#set text(size: 11pt)
#set par(justify: false, leading: 0.65em)
3. 仅在 处，且没有其他步骤应用于该状态；])
#place(top + left, dx: 87.36614227294922pt, dy: 376.4933776855469pt, block(width: 285.9942092895508pt, height: 11.076995849609375pt)[#set text(size: 11pt)
#set par(justify: false, leading: 0.65em)
4. ，且])
#place(top + left, dx: 199.57666015625pt, dy: 390.1553649902344pt, block(width: 2.75pt, height: 11.076995849609375pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
；])
#place(top + left, dx: 87.36614227294922pt, dy: 403.8173828125pt, block(width: 441.9933547973633pt, height: 24.738983154296875pt)[#set text(size: 11pt)
#set par(justify: false, leading: 0.65em)
5. 、 、 、与 随 的进入而产生，且不再被写入，而 是单调的，仅在 处且仅由 O-Retire 写入。])
#place(top + left, dx: 70.86614227294922pt, dy: 434.3643798828125pt, block(width: 458.4933547973633pt, height: 38.477996826171875pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
证明. 设步骤 在 处应用 。根据定义53，它分解为 ，其中 写入表1第五列所指出的字段，且不写入其他内容，而 是 ，是 的某次迭代的一次应用，或是累加器 ，后者是这些迭代所得逆的复合。])
#place(top + left, dx: 70.86614227294922pt, dy: 475.4273681640625pt, block(width: 456.2935256958008pt, height: 79.38702392578125pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
三者中的每一个都受定义48限制于 ，因此 不写入存在于 的纤维的任何字段，除了 ，连同注册所添加的条目以及其逆所写入的 。因此这两半划分了写入，而每个子句就是该划分在一个字段上的读法。对第二列和第三列的一种解读被使用了两次： 是唯一不携带已提交视图的生命周期状态，L-Begin 是唯一离开它的规则，L-Unload 是唯一进入它的规则，而其他每一行都将其前提的 原样带入结论。])
#place(top + left, dx: 70.86614227294922pt, dy: 564.1993408203125pt, block(width: 456.29334259033203pt, height: 11.0770263671875pt)[#set text(size: 11pt)
#set par(justify: false, leading: 0.65em)
（1）一个 不写入任何表，第五列未指名任何表，而一个 对存在的 不写入任何])
#place(top + left, dx: 101.79325103759766pt, dy: 577.861328125pt, block(width: 251.66631317138672pt, height: 11.0770263671875pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
。因此 只能在 处移动，并且只能在 内移动。])
#place(top + left, dx: 70.86614227294922pt, dy: 598.3233642578125pt, block(width: 458.49329376220703pt, height: 11.0770263671875pt)[#set text(size: 11pt)
#set par(justify: false, leading: 0.65em)
（2） 是 的组成部分，只有 会写入它，且仅在步骤所作用的纤维处写入，])
#place(top + left, dx: 70.86614227294922pt, dy: 611.9853515625pt, block(width: 456.2932815551758pt, height: 38.4010009765625pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
因此，按照上文的解读，
在 L-Begin 为
时产生，并在 L-Unload 为
时终止。
的一个片段是使
成立的区间，因此也是
在其上始终有定义的区间，所以这两条规则都不落在其内部。])
#place(top + left, dx: 70.86614227294922pt, dy: 659.7713623046875pt, block(width: 456.2934036254883pt, height: 24.739013671875pt)[#set text(size: 11pt)
#set par(justify: false, leading: 0.65em)
(3) 第四列，其中累加器仅出现在 L-Unload 处：其他规则采用前向映射
或
，并且没有
将映射作用于状态本身。])
#place(top + left, dx: 70.86614227294922pt, dy: 693.8953247070312pt, block(width: 456.29322052001953pt, height: 38.40106201171875pt)[#set text(size: 10.5pt)
#set par(justify: false, leading: 0.65em)
(4)
为
，并且根据上述解读，L-Begin 和 L-Unload 是仅有的两条规则，其前提与结论在
是否为
上不同。作用于某个
的步骤不写入任何
，而注册所添加的条目位于一个在
处不存在的名称上。])
#pagebreak()
#set page(width: 595.2755737304688pt, height: 841.8897705078125pt, margin: 0pt, fill: none)
#set text(font: ("Libertinus Serif", "Noto Serif CJK SC", "STIX Two Math"), size: 11pt, lang: "zh", fallback: true)
#set list(indent: 0pt, body-indent: 0.55em)
#place(top + left, dx: 0pt, dy: 0pt, image("redacted.pdf", page: 48, width: 100%))
#place(top + left, dx: 87.36614227294922pt, dy: 84.66536712646484pt, block(width: 439.7932815551758pt, height: 11.077003479003906pt)[#set text(size: 11pt)
#set par(justify: false, leading: 0.65em)
• 在
下：L-Iter、L-Finish 和 L-Raise 中无论哪一个])
#place(top + left, dx: 99.02613830566406pt, dy: 98.32735443115234pt, block(width: 163.98362731933594pt, height: 11.077003479003906pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
由
的值所选定的那一条适用；])
#place(top + left, dx: 87.36614227294922pt, dy: 111.98934173583984pt, block(width: 439.05799102783203pt, height: 11.077003479003906pt)[#set text(size: 11pt)
#set par(justify: false, leading: 0.65em)
• 在
下：如果
引发，否则])
#place(top + left, dx: 99.02613830566406pt, dy: 125.6513900756836pt, block(width: 312.95005798339844pt, height: 11.077003479003906pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
由 L-Divert 执行，使该迭代落地而不是中止它；])
#place(top + left, dx: 87.36614227294922pt, dy: 139.31338500976562pt, block(width: 276.1173782348633pt, height: 11.076995849609375pt)[#set text(size: 11pt)
#set par(justify: false, leading: 0.65em)
• 在
下：L-Leave 适用。])
#place(top + left, dx: 70.86614227294922pt, dy: 152.97537231445312pt, block(width: 456.29334259033203pt, height: 40.417266845703125pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
设没有纤维属于这些类型中的任何一种，从而留下某个
满足
。按如下方式构造
：给定
中的
，要么
，此时 L-Unload 作用于
且构造停止；要么存在
和
满足
以及])
#place(top + left, dx: 146.47195434570312pt, dy: 197.48910522460938pt, block(width: 85.08500671386719pt, height: 11.076995849609375pt)[#set text(size: 10.5pt)
#set par(justify: true, leading: 0.65em)
。在后一种情况下])
#place(top + left, dx: 70.86614227294922pt, dy: 248.75088500976562pt, block(width: 456.29334259033203pt, height: 81.05679321289062pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
第二个隶属关系是定理 63(3) 在
的片段处、且
位于其中时的结论，因此
。此外
：一个
纤维位于定义
的并集之外，所以在
处的
未被提供，或由不同于
的纤维提供。若
在
或
中，则它就会属于被排除的四种类型之一，因此它在
中且构造继续。这些
是
-递增的，因而由无环性互不相同，并且
有限，所以
构造停止。])
#place(top + left, dx: 70.86614227294922pt, dy: 339.1156921386719pt, block(width: 458.49329376220703pt, height: 31.615966796875pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
终止性。两个断言界定了
。（A）在使
恒为
的最大区间上，至多有
个步骤作用于
。])
#place(top + left, dx: 70.86614227294922pt, dy: 373.3166809082031pt, block(width: 456.2932815551758pt, height: 24.738983154296875pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
阅读表 1 的
列，从
带有
开始，该纤维经历一次 L-Leave 和
一次 L-Unload，然后，如果
，则经历一次 L-Begin 和至多
次落地，再加上第二次])
#place(top + left, dx: 70.86614227294922pt, dy: 400.64068603515625pt, block(width: 458.49329376220703pt, height: 72.52499389648438pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
L-Unload，其中最后一次着陆是一次 L-Raise；从 相对于一个 它用一次 L-Divert 取代 L-Leave，而从任何其他状态则取该序列的一个后缀。区间内不再有 L-Divert 或 L-Leave，L-Begin 所写入的 就是 自身，并且在 处，在 处带有 ，而在 处完全没有规则适用。(B) 如果 且步骤 作用于 ，那么要么 ，要么步骤 写入 。由])
#place(top + left, dx: 70.86614227294922pt, dy: 475.75067138671875pt, block(width: 456.2932815551758pt, height: 52.06298828125pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
定义 46： 的值是 以及 的各密钥提供者的表的函数；一个提供者满足 ，因而满足 ，并且根据引理 54(1)，表仅在一个作用于其自身纤维的步骤处改变。无环性在第一种情况下给出 ，而引理 54(5) 的单调性允许第二种情况在每个纤维发生一次 。])
#place(top + left, dx: 70.86614227294922pt, dy: 537.1986694335938pt, block(width: 456.29334259033203pt, height: 38.4010009765625pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
由 (A)，区间计数将 界定为 ，而由 (B)， 的每一轮要么消耗某个纤维的一个严格 -低于 的步骤，要么就是 所允许的那一轮，因此 。由于 是无环的且 有限，递归])
#place(top + left, dx: 70.86614227294922pt, dy: 631.8015747070312pt, block(width: 458.49329376220703pt, height: 11.0770263671875pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
是良基的并定义了带有 的 ；因此 有限且 。])
#place(top + left, dx: 70.86614227294922pt, dy: 646.2555541992188pt, block(width: 267.88297271728516pt, height: 11.0770263671875pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
由 (1)，一个无法被扩展的序列是静止的。])
#place(top + left, dx: 70.86614227294922pt, dy: 674.0175170898438pt, block(width: 456.29346466064453pt, height: 79.3870849609375pt)[#set text(size: 11pt)
#set par(justify: true, leading: 0.65em)
的有限性是假定而非推导出来的，而关于组件的一个条件 可给出这一点。一个宿主所持有的组件是在任何运行之前给定的有限多个程序，因此，如果没有组件能够——无论多么间接地——注册一个注册了其自身某个实例的组件的纤维，那么这些注册就构成一棵深度有界的树，而 界定了它的分支。该假定排除的是这样一种组件：它无界地注册自身的实例。])