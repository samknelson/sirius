import sys,re
# print conflict hunks with base, with N lines of context
ctx=int(sys.argv[2]) if len(sys.argv)>2 else 2
lines=open(sys.argv[1]).read().split("\n")
i=0;h=0
while i<len(lines):
    if lines[i].startswith("<<<<<<<"):
        h+=1
        start=i
        j=i
        while not lines[j].startswith(">>>>>>>"): j+=1
        print(f"===== hunk {h} @ line {start+1}")
        for k in range(max(0,start-ctx),start): print("  "+lines[k])
        for k in range(start,j+1): print("| "+lines[k])
        for k in range(j+1,min(len(lines),j+1+ctx)): print("  "+lines[k])
        i=j+1
    else: i+=1
