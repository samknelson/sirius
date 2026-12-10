import sys
# usage: res.py file choices   (choices: one char per hunk, or single char for all) o/t/u(ours+theirs)/v(theirs+ours)/b(base)
f=sys.argv[1]; ch=sys.argv[2]
lines=open(f).read().split("\n")
out=[];i=0;h=0
while i<len(lines):
    l=lines[i]
    if l.startswith("<<<<<<<"):
        o=[];b=[];t=[];cur=o;i+=1
        while not lines[i].startswith(">>>>>>>"):
            if lines[i].startswith("|||||||"): cur=b
            elif lines[i].startswith("======="): cur=t
            else: cur.append(lines[i])
            i+=1
        c=ch[h] if len(ch)>1 else ch
        h+=1
        out+={'o':o,'t':t,'u':o+t,'v':t+o,'b':b,'x':[]}[c]
        i+=1
    else:
        out.append(l); i+=1
if len(ch)>1 and len(ch)!=h: sys.exit(f"{f}: {h} hunks but {len(ch)} choices")
open(f,"w").write("\n".join(out))
print(f"{f}: resolved {h}")
