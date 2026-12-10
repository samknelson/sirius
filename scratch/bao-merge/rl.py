import re
PAT=re.compile(r"<<<<<<< ours\n(.*?)\|\|\|\|\|\|\| base\n(.*?)=======\n(.*?)>>>>>>> theirs\n",re.S)
O=lambda o,b,t:o
T=lambda o,b,t:t
U=lambda o,b,t:o+t
V=lambda o,b,t:t+o
def S(text): return lambda o,b,t:text
def apply(p,fs):
    s=open(p).read()
    hs=list(PAT.finditer(s))
    assert len(hs)==len(fs),(p,len(hs),len(fs))
    out=[];last=0
    for f,m in zip(fs,hs):
        out.append(s[last:m.start()]); out.append(f(m.group(1),m.group(2),m.group(3))); last=m.end()
    out.append(s[last:]); open(p,"w").write("".join(out))
