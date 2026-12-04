import os,re,subprocess,sys
moves={}  # old->new
def plan(src_dir,dst_dir):
    if os.path.isfile(src_dir):
        moves[src_dir]=dst_dir; return
    for root,_,files in os.walk(src_dir):
        for f in files:
            o=os.path.join(root,f); moves[o]=os.path.join(dst_dir,os.path.relpath(o,src_dir))
for a,b in [(x.split("=>")[0],x.split("=>")[1]) for x in sys.argv[1:]]:
    plan(a,b)
EXTS=(".ts",".tsx",".mts",".js",".mjs")
IMP=re.compile(r"""((?:from|import|vi\.mock|import\(|require\()\s*\(?\s*['"])(\.{1,2}/[^'"]+)(['"])""")
def resolve(fromfile,spec):
    base=os.path.normpath(os.path.join(os.path.dirname(fromfile),spec))
    stem=re.sub(r"\.(js|ts|tsx|mjs)$","",base)
    for cand in [base,stem+".ts",stem+".tsx",stem+".mts",os.path.join(stem,"index.ts"),os.path.join(stem,"index.tsx"),stem+".js",stem]:
        if os.path.isfile(cand): return cand,base,stem
    return None,base,stem
def rel(fromfile,target_path,spec):
    r=os.path.relpath(target_path,os.path.dirname(fromfile))
    if not r.startswith("."): r="./"+r
    return r
def newpath_for(p): return moves.get(p,p)
def rewrite(file_old,file_new,text):
    def sub(m):
        spec=m.group(2)
        found,base,stem=resolve(file_old,spec)
        if not found: return m.group(0)
        tgt_new=newpath_for(found)
        # keep same spec style: compute new spec relative path to the equivalent of `base`
        if found==base or found==stem: tb=tgt_new
        else:
            # spec omitted extension or used .js or index
            suffix=found[len(stem):]  # e.g. ".ts" or "/index.ts"
            tgt_stem=tgt_new[:len(tgt_new)-len(suffix)]
            tb=tgt_stem+base[len(stem):]  # re-add .js if present
        if file_old==file_new and tgt_new==found: return m.group(0)
        return m.group(1)+rel(file_new,tb,spec)+m.group(3)
    return IMP.sub(sub,text)
# collect all code files
allfiles=subprocess.check_output(["git","ls-files","-co","--exclude-standard"]).decode().split("\n")
allfiles=[f for f in allfiles if f.endswith(EXTS) and os.path.isfile(f) and not f.startswith("node_modules")]
changed=0
newtexts={}
for f in allfiles:
    t=open(f).read()
    nt=rewrite(f,newpath_for(f),t)
    if nt!=t or f in moves: newtexts[f]=nt
for f,nt in newtexts.items():
    if f in moves:
        dst=moves[f]; os.makedirs(os.path.dirname(dst),exist_ok=True)
        subprocess.check_call(["git","mv",f,dst]); open(dst,"w").write(nt)
    else:
        open(f,"w").write(nt); changed+=1
# non-code files moved too
for o,n in moves.items():
    if os.path.exists(o):
        os.makedirs(os.path.dirname(n),exist_ok=True); subprocess.check_call(["git","mv",o,n])
print("moved",len(moves),"rewrote importers",changed)
