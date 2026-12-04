import nodemailer from "nodemailer";import fs from "fs";
const TERMOS=["treinamento","consultoria","auditoria","terceirização","terceirizacao","dedicação exclusiva","dedicacao exclusiva","cessão de mão de obra","postos de trabalho","apoio técnico-administrativo","apoio administrativo","disponibilização de profissionais","serviços continuados com mão de obra","alocação de profissionais","mão de obra especializada","mão de obra","vigilância","limpeza e conservação","recepção","copeiragem","motorista"];
const MODS=[6,4,8],ESF=["F"],VMIN=130000,DIAS=60,MAXP=10;
const UFS="AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ");
const norm=s=>(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase(),T=TERMOS.map(norm);
const brl=v=>v==null?"—":v.toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const dt=s=>s?new Date(s).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:"America/Sao_Paulo"}):"—";
const fim=new Date(Date.now()+DIAS*864e5).toISOString().slice(0,10).replace(/-/g,"");
const prev=fs.existsSync("vistos.json")?JSON.parse(fs.readFileSync("vistos.json","utf8")):[],vistos=new Set(prev);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function get(u){for(let i=0;i<3;i++){try{const r=await fetch(u,{signal:AbortSignal.timeout(60000)});if(r.status==204)return null;if(!r.ok)throw new Error("HTTP "+r.status);return await r.json()}catch(e){if(i==2)throw e;await sleep(1500*(i+1))}}}
const tasks=[];UFS.forEach(u=>MODS.forEach(m=>tasks.push([u,m])));const nt=tasks.length,achados=new Map();let falhas=0,lidas=0;
async function work(){while(tasks.length){const[uf,m]=tasks.shift();try{for(let p=1;p<=MAXP;p++){
const d=await get(`https://pncp.gov.br/api/consulta/v1/contratacoes/proposta?dataFinal=${fim}&codigoModalidadeContratacao=${m}&uf=${uf}&pagina=${p}&tamanhoPagina=50`);
if(!d||!d.data?.length)break;lidas+=d.data.length;
for(const x of d.data){const o=x.orgaoEntidade||{},u=x.unidadeOrgao||{};if(!ESF.includes(o.esferaId)||(x.valorTotalEstimado||0)<VMIN)continue;
const n=norm((x.objetoCompra||"")+" "+(x.informacaoComplementar||""));if(!T.some(t=>n.includes(t)))continue;
achados.set(x.numeroControlePNCP,{id:x.numeroControlePNCP,cidade:u.municipioNome,uf:u.ufSigla,orgao:o.razaoSocial,modalidade:x.modalidadeNome,objeto:x.objetoCompra,valor:x.valorTotalEstimado,prazo:x.dataEncerramentoProposta,link:`https://pncp.gov.br/app/editais/${o.cnpj}/${x.anoCompra}/${x.sequencialCompra}`})}
if(p>=(d.totalPaginas||1))break}}catch(e){falhas++}}}
await Promise.all([work(),work(),work(),work()]);
if(lidas==0){console.error("Nenhuma contratação lida: o PNCP pode estar bloqueando o acesso a partir do GitHub.");process.exit(1)}
const todos=[...achados.values()].sort((a,b)=>new Date(a.prazo)-new Date(b.prazo));
const novas=todos.filter(r=>!vistos.has(r.id)),urg=todos.filter(r=>vistos.has(r.id)&&new Date(r.prazo)-Date.now()<3*864e5);
const tab=(t,l)=>l.length?`<h3>${t} (${l.length})</h3><table border="1" cellpadding="5" style="border-collapse:collapse;font:13px Arial"><tr style="background:#eee"><th>Cidade/UF</th><th>Órgão</th><th>Modalidade</th><th>Objeto</th><th>Valor</th><th>Prazo da proposta</th><th>Link</th></tr>${l.map(r=>`<tr><td>${r.cidade||""}/${r.uf||""}</td><td>${r.orgao||""}</td><td>${r.modalidade||""}</td><td>${(r.objeto||"").slice(0,400)}</td><td>${brl(r.valor)}</td><td>${dt(r.prazo)}</td><td><a href="${r.link}">PNCP</a></td></tr>`).join("")}</table>`:"";
const html=`<p>Licitações federais de mão de obra/serviços (valor a partir de ${brl(VMIN)}), proposta aberta. ${lidas} contratações analisadas.</p>${tab("🆕 Novas desde o último envio",novas)}${tab("⏰ Encerrando em até 3 dias",urg)}${novas.length||urg.length?"":"<p>Sem novidades hoje.</p>"}${falhas?`<p><i>Aviso: ${falhas} de ${nt} consultas falharam.</i></p>`:""}<p>Planilha completa em anexo (${todos.length} licitações).</p>`;
const q=s=>'"'+String(s??"").replace(/"/g,'""').replace(/\s+/g," ")+'"',cols=["cidade","uf","orgao","modalidade","objeto","valor","prazo","link"];
const csv="\ufeff"+[cols.join(";")].concat(todos.map(r=>cols.map(c=>q(r[c])).join(";"))).join("\r\n");
const tr=nodemailer.createTransport({host:"smtp.gmail.com",port:465,secure:true,auth:{user:process.env.SMTP_USER,pass:process.env.SMTP_PASS}});
await tr.sendMail({from:process.env.SMTP_USER,to:process.env.EMAIL_TO||process.env.SMTP_USER,subject:`Licitações ${new Date().toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"})}: ${novas.length} novas`,html,attachments:[{filename:"licitacoes.csv",content:csv}]});
fs.writeFileSync("vistos.json",JSON.stringify([...new Set([...todos.map(r=>r.id),...prev])].slice(0,5000)));
console.log("Enviado:",novas.length,"novas de",todos.length);
