import fs from "fs";
const r=JSON.parse(fs.readFileSync(process.argv[2],"utf8"));
for(const f of r.testResults){ if(f.status==="passed") continue;
 const name=f.name.replace(/.*\/repo\//,"");
 const fails=f.assertionResults.filter(a=>a.status==="failed");
 const msgs=[...new Set(fails.map(a=>(a.failureMessages[0]||"").split("\n")[0].slice(0,160)))];
 console.log(`${name}  failed=${fails.length}/${f.assertionResults.length}`);
 if(!fails.length) console.log("   ! "+(f.message||"").split("\n")[0].slice(0,200));
 for(const m of msgs.slice(0,4)) console.log("   - "+m);
}
