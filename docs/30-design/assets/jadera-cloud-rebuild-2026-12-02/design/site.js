
let saved;try{saved=localStorage.getItem('jadera-design-theme');}catch{}
if(saved==='light')document.documentElement.dataset.theme='light';
function label(){document.getElementById('themeButton').textContent=document.documentElement.dataset.theme==='light'?'深色模式':'浅色模式';}label();
document.getElementById('themeButton').addEventListener('click',()=>{const t=document.documentElement.dataset.theme==='light'?'dark':'light';document.documentElement.dataset.theme=t;try{localStorage.setItem('jadera-design-theme',t);}catch{}label();});
document.getElementById('printButton').addEventListener('click',()=>window.print());
