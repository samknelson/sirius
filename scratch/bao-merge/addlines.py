import difflib
def added(b,t):
    bl=b.splitlines(True); tl=t.splitlines(True)
    out=[]
    for op,i1,i2,j1,j2 in difflib.SequenceMatcher(None,bl,tl,autojunk=False).get_opcodes():
        if op in("insert","replace"): out+=tl[j1:j2]
    return "".join(out)
A=lambda o,b,t:o+added(b,t)
