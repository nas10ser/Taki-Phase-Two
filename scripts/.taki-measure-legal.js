// one-off measurement harness (not a guard) — renders the public pages and counts words
const fs=require('fs'), path=require('path'), cp=require('child_process'), Module=require('module');
const root=path.resolve(__dirname,'..');
const out=fs.mkdtempSync(path.join(root,'node_modules','.cache-taki-seo-'));
const srcs=['About','Terms','Privacy','Refund','FAQ','Contact','DeleteAccount']
  .map(n=>path.join(root,'src/pages/legal/'+n+'.tsx'))
  .concat([path.join(root,'src/pages/legal/LegalLayout.tsx')]);
const tsc=cp.spawnSync('npx',['tsc',...srcs,'--outDir',out,'--rootDir',path.join(root,'src'),
  '--module','commonjs','--target','es2019','--jsx','react','--esModuleInterop','--skipLibCheck','--moduleResolution','node'],
  {cwd:root,encoding:'utf8'});
console.error('tsc status',tsc.status, String(tsc.stdout||'').slice(0,1500));

const React=require(path.join(root,'node_modules','react'));
const {renderToStaticMarkup}=require(path.join(root,'node_modules','react-dom','server'));

let LANG='ar';
const stub=(name,fn)=>{ const m=new Module(name); m.exports=fn; m.loaded=true; require.cache[name]=m; };
const orig=Module._load;
Module._load=function(req,parent,isMain){
  if(req==='react-router-dom') return { Link:(p)=>React.createElement('a',{href:p.to},p.children), useHistory:()=>({push(){},goBack(){},length:1}), useLocation:()=>({pathname:'/',search:'',hash:''}) };
  if(/context\/AppContext$/.test(req)) return { useApp:()=>({language:LANG, platformSettings:{contactEmails:{info:'info@takisa.net',support:'support@takisa.net',legal:'legal@takisa.net',privacy:'privacy@takisa.net'}}}) };
  if(/components\/OperatorIdentityBlock$/.test(req)) return { __esModule:true, default:()=>React.createElement('div',null,'[operator-identity-block]') };
  if(/components\/HoldHours$/.test(req)) return { __esModule:true, default:()=>React.createElement('span',null,'[hold-hours]') };
  if(/components\/RefundWindowHours$/.test(req)) return { RefundWindowHours:()=>React.createElement('span',null,'[refund-window]'), __esModule:true, default:()=>React.createElement('span',null,'[refund-window]') };
  if(/components\/ChatWindowHours$/.test(req)) return { __esModule:true, default:()=>React.createElement('span',null,'[chat-window]') };
  if(/components\/PromoPushToggleRow$/.test(req)) return { __esModule:true, default:()=>null };
  if(/components\/AnalyticsToggleRow$/.test(req)) return { __esModule:true, default:()=>React.createElement('div',null,'[analytics-toggle]') };
  if(/data\/operatorIdentity$/.test(req)) return { useOperatorIdentity:()=>({legalName:'',registryNumber:'',vatNumber:'',nationalAddress:'',complete:false,vatRegistered:false,loading:false}), identityLabels:()=>({}) };
  return orig.apply(this,arguments);
};

const strip=h=>h.replace(/<style[\s\S]*?<\/style>/g,'').replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ').replace(/&[a-z]+;/g,' ');
const arWords=t=>(t.match(/[؀-ۿݐ-ݿ]+/g)||[]).length;
const allWords=t=>(t.trim().split(/\s+/).filter(Boolean)).length;

const pages=['About','Terms','Privacy','Refund','FAQ','Contact','DeleteAccount'];
const rows=[];
for(const p of pages){
  for(const lang of ['ar','en']){
    LANG=lang;
    let html;
    try{ const C=require(path.join(out,'pages','legal',p+'.js')).default; html=renderToStaticMarkup(React.createElement(C)); }
    catch(e){ console.error(p,lang,'RENDER FAIL',e.message); continue; }
    const txt=strip(html);
    const h=(tag)=> (html.match(new RegExp('<'+tag+'[ >]','g'))||[]).length;
    rows.push({page:p,lang,chars:txt.replace(/\s+/g,' ').trim().length,words:allWords(txt),ar:arWords(txt),
      h1:h('h1'),h2:h('h2'),h3:h('h3'),h4:h('h4'),details:h('details'),summary:h('summary'),li:h('li'),table:h('table'),a:h('a')});
    if(lang==='ar') fs.writeFileSync('/private/tmp/claude-501/-Users-nasser-Desktop-TAKI/3be244f6-c3f0-4551-a429-26b2cc49b46a/scratchpad/'+p+'.ar.html',html);
  }
}
console.log(JSON.stringify(rows,null,1));
