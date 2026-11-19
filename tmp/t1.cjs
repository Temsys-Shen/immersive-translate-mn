const vm=require('vm');const fs=require('fs');
const ctx={module:{exports:{}},console};vm.createContext(ctx);
vm.runInContext(fs.readFileSync('native/LatexText.js','utf8'),ctx);
const L=ctx.module.exports;
const cases=['$\\Gamma$','$\\mathfrak{D}_\\Gamma$','$\\mathcal{G}amma$','上下文 $\\Gamma$ 上'];
for(const s of cases) console.log(JSON.stringify(s),'=>',L.render(s));
