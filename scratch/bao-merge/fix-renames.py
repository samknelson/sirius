import os,re,subprocess,sys
MAP={"server/services/component-cache":"server/services/component/cache",
"server/services/component-schema-push":"server/services/component/schema-push",
"server/services/component-lifecycle":"server/services/component/lifecycle",
"server/lib/json-schema-validator":"server/utils/json-schema-validator",
"server/services/empty-db-bootstrap":"server/services/boot/empty-db-bootstrap",
"server/cron/scheduler":"server/plugins/system/cron/scheduler",
"server/flood/registry":"server/plugins/system/flood/registry",
"server/trust/eligibility/executor":"server/plugins/trust/eligibility/executor",
"server/modules/masquerade":"server/modules/masquerade"}
IMP=re.compile(r"""((?:from|import|vi\.mock|import\(|require\()\s*\(?\s*['"])(\.{1,2}/[^'"]+)(['"])""")
files=[f for f in subprocess.check_output(["git","ls-files","-co","--exclude-standard"]).decode().split("\n") if f.endswith((".ts",".tsx",".mts")) and os.path.isfile(f)]
def exists(base):
    stem=re.sub(r"\.(js|ts|tsx)$","",base)
    return any(os.path.isfile(c) for c in [base,stem+".ts",stem+".tsx",os.path.join(stem,"index.ts")])
left=[]
for f in files:
    t=open(f).read()
    def sub(m):
        spec=m.group(2); base=os.path.normpath(os.path.join(os.path.dirname(f),spec))
        if exists(base): return m.group(0)
        ext=re.search(r"\.(js|ts)$",base); stem=base[:ext.start()] if ext else base
        # direct mapping, or component-relative mis-depth: strip leading components/<id>/ when the rest exists at root
        cand=None
        for k,v in MAP.items():
            if stem==k or stem.endswith("/"+k[len("server/"):]) and False: pass
        s2=stem
        if s2.startswith("components/"):
            rest="/".join(s2.split("/")[2:])
            if exists(rest): s2=rest
            elif rest in MAP: s2=MAP[rest]
        if s2 in MAP: s2=MAP[s2]
        if s2!=stem and exists(s2):
            r=os.path.relpath(s2,os.path.dirname(f)); r=r if r.startswith(".") else "./"+r
            if ext: r+=ext.group(0)
            return m.group(1)+r+m.group(3)
        left.append((f,spec)); return m.group(0)
    nt=IMP.sub(sub,t)
    if nt!=t: open(f,"w").write(nt); print("fixed",f)
for x in left:
    if not x[1].endswith(">") : print("LEFT",*x)
