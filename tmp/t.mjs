await import('/Users/shenshichao/Projects/immersive-translate/native/LatexText.js');
const L=globalThis.MNITLatexText;
const cases=['ε_Γ := 𝒟_Γ × 𝒫_Γ × ℰ_Γ','这是正文 snake_case 标识符不变','设 \\mathcal{E}^{A}_{\\Sigma} 为范畴','父项 𝒰_{root} 是父项，或根标记。','普通中文句子，没有公式。','其中 $x^2$ 与 ε 都出现'];
for(const c of cases)console.log(JSON.stringify(c),'=>',L.render(c));
