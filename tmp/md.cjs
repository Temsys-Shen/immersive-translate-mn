
const fs=require('fs'),vm=require('vm');
const ctx=vm.createContext({Math,String,Boolean,Array,JSON,RegExp,Error,Number,Object});
for(const n of ['LatexText','MarkdownText']){vm.runInContext(fs.readFileSync('native/'+n+'.js','utf8'),ctx,{filename:n});}
const M=ctx.MNITMarkdownText;
const cases=[
 '**加粗** 与 *斜体* 以及 ~~删除~~',
 '设 **$E=mc^2$** 成立',
 'snake_case 只是普通标识符',
 '- 第一项\n- 第二项',
 '## 小节标题',
 '用 `code` 与 [链接](https://x)',
 '<script>alert(1)</script>',
 '**加粗**中文后面',
 '最小集合 ε_Γ := 𝒟_Γ × 𝒫_Γ，包含单位',
 '2 * 3 = 6'
];
for(const c of cases) console.log(JSON.stringify(c),'=>',M.render(c));
