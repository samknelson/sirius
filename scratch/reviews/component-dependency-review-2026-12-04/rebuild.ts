// Disposable, retained analysis tool; not product code or a permanent check.
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import {execFileSync} from "node:child_process";
import {discoverComponentDirectories, auditComponentTableLinks} from "../../../scripts/optional-components";
const root=process.cwd(), out=path.dirname(new URL(import.meta.url).pathname);
const read=(f:string)=>fs.readFileSync(path.resolve(root,f),"utf8");
const source=(f:string)=>ts.createSourceFile(f,read(f),ts.ScriptTarget.Latest,true,f.endsWith("tsx")?ts.ScriptKind.TSX:ts.ScriptKind.TS);
const prop=(o:ts.ObjectLiteralExpression,k:string)=>o.properties.find(p=>p.name?.getText().replace(/['"]/g,"")===k) as ts.PropertyAssignment|undefined;
const strings=(p:any):string[]=>p&&ts.isArrayLiteralExpression(p)?p.elements.filter(ts.isStringLiteral).map((s:any)=>s.text):[];
const defs:any[]=[];
const sf=source("shared/components.ts");
function core(n:ts.Node){if(ts.isVariableDeclaration(n)&&n.name.getText()==="componentRegistry"&&n.initializer&&ts.isArrayLiteralExpression(n.initializer))
 for(const o of n.initializer.elements)if(ts.isObjectLiteralExpression(o)){
 const id=prop(o,"id")?.initializer;if(id&&ts.isStringLiteral(id))defs.push({id:id.text,dependsOn:strings(prop(o,"dependsOnComponents")?.initializer),definition:"shared/components.ts",line:sf.getLineAndCharacterOfPosition(o.getStart()).line+1});}
 ts.forEachChild(n,core);}core(sf);
const dirs=discoverComponentDirectories(root);for(const d of dirs)if(!defs.some(x=>x.id===d.id))defs.push({...d});
const declared=new Map<string,string[]>(defs.map(d=>[d.id,d.dependsOn]));
function reach(s:string,set=new Set<string>()){for(const t of declared.get(s)??[])if(!set.has(t)){set.add(t);reach(t,set);}return set;}
const corePaths:[string,string][]=[
 ["server/storage/worker-comms-compliance","worker.comms_compliance"],
 ["server/services/benefits-scan","trust.benefits.scan"],
 ["server/storage/sitespecific/btu/political","sitespecific.btu.political"],
 ["shared/schema/sitespecific/btu/political","sitespecific.btu.political"],
 ["server/modules/sitespecific/btu/political","sitespecific.btu.political"],
 ["server/storage/sitespecific/btu","sitespecific.btu"],["server/modules/sitespecific/btu","sitespecific.btu"],["shared/schema/sitespecific/btu","sitespecific.btu"],
 ["server/storage/trust/eligibility-exemptions","trust.benefits.eligibility.exemptions"],
 ["shared/schema/trust/eligibility-exemptions","trust.benefits.eligibility.exemptions"],
 ["server/storage/wmb-scan-queue","trust.benefits.scan"],["server/services/wmb-scan","trust.benefits.scan"],
 ["server/storage/trust/elections","trust.elections"],["server/modules/trust/elections","trust.elections"],["shared/schema/trust/elections","trust.elections"],
 ["server/storage/ledger-payment-batch","ledger.payment.batch"],["shared/schema/ledger/payment-batch","ledger.payment.batch"],
 ["server/storage/dispatch/job-group","dispatch.job_group"],["shared/schema/dispatch/job-group","dispatch.job_group"],
 ["server/storage/dispatch/facility","dispatch.facility"],["shared/schema/dispatch/facility","dispatch.facility"],
 ["server/modules/dispatch","dispatch"],["server/storage/dispatch","dispatch"],["shared/schema/dispatch","dispatch"],["server/plugins/dispatch","dispatch"],
 ["server/storage/trust/providers","trust.providers"],["server/modules/trust/providers","trust.providers"],
 ["server/storage/trust/benefit","trust.benefits"],["server/storage/trust/wmb","trust.benefits"],["server/modules/trust/benefit","trust.benefits"],["server/modules/trust/wmb","trust.benefits"],
 ["server/storage/worker-benefit-role-history","trust.benefits"],
 ["server/storage/ledger","ledger"],["server/modules/ledger","ledger"],["server/plugins/ledger","ledger"],["shared/schema/ledger","ledger"],
 ["server/storage/bulk","bulk"],["server/modules/bulk","bulk"],["shared/schema/bulk","bulk"],
 ["server/storage/facilit","facility"],["server/modules/facilit","facility"],["shared/schema/facility","facility"],
 ["server/storage/cardcheck","cardcheck"],["server/modules/cardcheck","cardcheck"],["shared/schema/cardcheck","cardcheck"],
 ["server/storage/contract","contract"],["server/modules/contract","contract"],["shared/schema/contract","contract"],
 ["server/storage/events","event"],["server/modules/events","event"],["shared/schema/event","event"],
 ["server/storage/bargaining","bargainingunits"],
];
function owner(f:string):string|null{const m=/^components\/([^/]+)\//.exec(f);if(m)return m[1];return corePaths.find(([p])=>f.startsWith(p))?.[1]??null;}
const namespaces:Record<string,string>={ledger:"ledger",workerCommsCompliance:"worker.comms_compliance",trustBenefits:"trust.benefits",trustProviders:"trust.providers",trustProviderContacts:"trust.providers",trust:"trust.benefits",trustWmbEvents:"trust.benefits",workerBenefitRoleHistory:"trust.benefits",wmbScanQueue:"trust.benefits.scan",workerTrustElections:"trust.elections",trustBenefitEligibilityExemptions:"trust.benefits.eligibility.exemptions",cardcheckDefinitions:"cardcheck",cardchecks:"cardcheck",facilities:"facility",facilityContacts:"facility",dispatchJobs:"dispatch",dispatches:"dispatch",dispatchJobGroups:"dispatch.job_group",dispatchJobFacility:"dispatch.facility",events:"event",eventOccurrences:"event",eventParticipants:"event",bargainingUnits:"bargainingunits",contracts:"contract",companies:"employer.company",employerCompanies:"employer.company",bulkMessages:"bulk",bulkRecipients:"bulk",btuCsg:"sitespecific.btu",btuEmployerMap:"sitespecific.btu",btuTerritories:"sitespecific.btu",btuSchoolTypes:"sitespecific.btu",btuRegions:"sitespecific.btu",btuSchoolAttributes:"sitespecific.btu",btuPolitical:"sitespecific.btu.political"};
for(const d of dirs)if(d.storage){const f=source(d.storage);function visit(n:ts.Node){if(ts.isFunctionDeclaration(n)&&n.name?.text==="createStorage"&&n.body)for(const r of n.body.statements)if(ts.isReturnStatement(r)&&r.expression&&ts.isObjectLiteralExpression(r.expression))for(const p of r.expression.properties)if(p.name)namespaces[p.name.getText().replace(/['"]/g,"")]=d.id;ts.forEachChild(n,visit);}visit(f);}
const files=execFileSync("git",["ls-files","--","components","server","shared","client/src","scripts"],{encoding:"utf8",maxBuffer:20e6}).split("\n").filter(f=>/\.[cm]?tsx?$/.test(f)&&!f.endsWith(".d.ts"));
const options={moduleResolution:ts.ModuleResolutionKind.Bundler,module:ts.ModuleKind.ESNext,baseUrl:root,paths:{"@/*":["client/src/*"],"@shared/*":["shared/*"]}};
const cache=ts.createModuleResolutionCache(root,x=>x,options);
function resolve(f:string,s:string){const r=ts.resolveModuleName(s,path.resolve(root,f),options,ts.sys,cache).resolvedModule?.resolvedFileName;return r?path.relative(root,r):null;}
type Edge={from:string|null,to:string,kind:string,file:string,line:number,symbol:string,scope:string,direct:boolean,transitive:boolean,gateMarkers:string[]};
const edges:Edge[]=[], unresolved:any[]=[];
function scope(f:string){return /\/tests?\/|\.test\.|\.spec\./.test(f)?"test":f.startsWith("scripts/migrate/")?"historical-migration":f.includes("/scripts/")||f.startsWith("scripts/")?"tool":f.includes("/generated/")?"generated":"production";}
const seen=new Set<string>();
function add(from:string|null,to:string|undefined,kind:string,file:string,n:ts.Node|number,symbol:string,gates:string[]=[]){
 if(!to||from===to)return;const line=typeof n==="number"?n:sourceCache.get(file)!.getLineAndCharacterOfPosition(n.getStart()).line+1;
 const key=[from,to,kind,file,line,symbol].join("|");if(seen.has(key))return;seen.add(key);
 edges.push({from,to,kind,file,line,symbol,scope:scope(file),direct:!!from&&!!declared.get(from)?.includes(to),transitive:!!from&&reach(from).has(to),gateMarkers:gates});
}
const sourceCache=new Map<string,ts.SourceFile>();
// Direct/literal imports, explicit storage namespaces, and literal component gates.
for(const file of files){const text=read(file), f=source(file);sourceCache.set(file,f);const from=owner(file);
 const gates=[...text.matchAll(/(?:requireComponent|isComponentEnabled(?:Sync)?|requiredComponent)\s*[:(]\s*["']([^"']+)["']/g)].map(m=>m[1]);
 function walk(n:ts.Node){
 if(ts.isImportDeclaration(n)&&ts.isStringLiteral(n.moduleSpecifier)){const target=resolve(file,n.moduleSpecifier.text);if(target)add(from,owner(target)??undefined,n.importClause?.isTypeOnly?"type-import":"import",file,n,n.moduleSpecifier.text,gates);}
 if(ts.isExportDeclaration(n)&&n.moduleSpecifier&&ts.isStringLiteral(n.moduleSpecifier)){const target=resolve(file,n.moduleSpecifier.text);if(target)add(from,owner(target)??undefined,n.isTypeOnly?"type-reexport":"reexport",file,n,n.moduleSpecifier.text,gates);}
 if(ts.isCallExpression(n)&&n.expression.kind===ts.SyntaxKind.ImportKeyword&&n.arguments[0]&&ts.isStringLiteral(n.arguments[0])){const target=resolve(file,n.arguments[0].text);if(target)add(from,owner(target)??undefined,"dynamic-import",file,n,n.arguments[0].text,gates);}
 if(ts.isPropertyAccessExpression(n)&&namespaces[n.name.text]){
 const base=n.expression.getText(f);if(/(?:^|\.)(?:storage|Storage)$/.test(base)||base==="this"){
 add(from,namespaces[n.name.text],"storage",file,n,n.parent&&ts.isPropertyAccessExpression(n.parent)?n.parent.getText(f):n.getText(f),gates);}}
 if(ts.isStringLiteral(n)&&declared.has(n.text)&&n.parent&&(
 ts.isCallExpression(n.parent)&&/requireComponent|isComponentEnabled/.test(n.parent.expression.getText(f))||
 ts.isPropertyAssignment(n.parent)&&/requiredComponent/.test(n.parent.name.getText(f))))add(from,n.text,"component-gate",file,n,n.text,gates);
 ts.forEachChild(n,walk);
 }walk(f);
}
for(const l of auditComponentTableLinks(root))add(l.from??owner(l.where.replace(/:\d+$/,"")),l.owner,"table-"+l.kind,l.where.replace(/:\d+$/,""),Number(l.where.match(/:(\d+)$/)?.[1]),l.table);
// SCCs: source-level observations are candidates, not proven runtime cycles.
function scc(es:{from:string|null,to:string}[]){const adj=new Map<string,Set<string>>();for(const d of defs)adj.set(d.id,new Set());for(const e of es)if(e.from&&adj.has(e.from)&&adj.has(e.to))adj.get(e.from)!.add(e.to);
let index=0;const idx=new Map<string,number>(),low=new Map<string,number>(),stack:string[]=[],on=new Set<string>(),groups:string[][]=[];
function v(x:string){idx.set(x,index);low.set(x,index++);stack.push(x);on.add(x);for(const y of adj.get(x)??[]){if(!idx.has(y)){v(y);low.set(x,Math.min(low.get(x)!,low.get(y)!));}else if(on.has(y))low.set(x,Math.min(low.get(x)!,idx.get(y)!));}
if(low.get(x)===idx.get(x)){const g:string[]=[];let y;do{y=stack.pop()!;on.delete(y);g.push(y);}while(y!==x);if(g.length>1)groups.push(g.sort());}}
for(const x of adj.keys())if(!idx.has(x))v(x);return groups;}
const de=defs.flatMap(d=>d.dependsOn.map((to:string)=>({from:d.id,to})));
const functional=edges.filter(e=>!e.kind.startsWith("type-")&&e.kind!=="component-gate"&&e.scope!=="generated"&&e.scope!=="test"&&e.scope!=="historical-migration");
const maps={snapshot:execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),components:defs.map(d=>({id:d.id,dependsOn:d.dependsOn,reachable:[...reach(d.id)].sort(),observed:[...new Set(functional.filter(e=>e.from===d.id).map(e=>e.to))].sort()})).sort((a,b)=>a.id.localeCompare(b.id)),namespaces,coreOwnershipPrefixes:corePaths,cycles:{declared:scc(de),productionObserved:scc([...de,...functional.filter(e=>e.scope==="production")]),includingTools:scc([...de,...functional])}};
fs.writeFileSync(path.join(out,"maps.json"),JSON.stringify(maps,null,2));
fs.writeFileSync(path.join(out,"edge-inventory.json"),JSON.stringify({snapshot:maps.snapshot,method:"AST direct imports + storage namespaces + existing table audit; gates are file-level candidates, never proof",edges,unresolved},null,2));
const pairs=new Map<string,Edge[]>();for(const e of functional){if(!e.from||e.direct||e.transitive)continue;const k=e.from+" -> "+e.to;if(!pairs.has(k))pairs.set(k,[]);pairs.get(k)!.push(e);}
let summary=`Snapshot ${maps.snapshot}\nComponents ${defs.length}; files ${files.length}; evidence ${edges.length}\n\n`;
for(const [k,v]of [...pairs].sort((a,b)=>a[0].localeCompare(b[0]))){summary+=`${k}: ${v.length} [${[...new Set(v.map(e=>e.scope))]}]\n`;for(const e of v.slice(0,6))summary+=`  ${e.file}:${e.line} [${e.kind}] ${e.symbol}\n`;}
summary+="\nCYCLES\n"+JSON.stringify(maps.cycles,null,2);
fs.writeFileSync(path.join(out,"candidates.txt"),summary);console.log(summary);
