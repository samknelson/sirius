o=open("../uo/merged.ts").read(); decl=open("../uo/decl.ts").read(); bao=open("../uo/bao_entries.ts").read()
def rep(s,a,b,n=1):
    assert s.count(a)==n,(a[:80],s.count(a)); return s.replace(a,b)
def entry(s,name):
    i=s.index(f'  "{name}": {{\n'); j=s.index("\n  },\n",i)+len("\n  },\n"); return i,j
i,j=entry(o,"ledger-payment-type"); a,b=entry(decl,"ledger-payment-type")
o=o[:i]+decl[a:b]+o[j:]
k="\n} as unknown as Record<OptionsTypeName, OptionsTableMetadata<any>>;"
o=rep(o,k,"\n"+bao.rstrip("\n")+k)
o=rep(o,'''      validate.validateOrThrow(type);
      const metadata = getTable(type) as any;
      if (metadata.writeSchema) data = metadata.writeSchema.parse(data);
      
      if (metadata.supportsParent && data.parent) {
        const allItems = await this.list(type);
        const parentExists = allItems.some((item: any) => item.id === data.parent);
        if (!parentExists) {
          throw new Error("Parent does not exist");
        }
      }
      
      const client = getClient();
      const { table } = getTable(type);
      const [result] = (await client.insert(table as any).values(data as any).returning()) as any[];
      return result;
    },''','''      validate.validateOrThrow(type);
      const metadata = getTable(type) as any;
      const write = async () => {
        if (metadata.beforeWrite) {
          await metadata.beforeWrite({ operation: "create", values: data, client: getClient() as TransactionClient });
        }
        if (metadata.writeSchema) data = metadata.writeSchema.parse(data);

        if (metadata.supportsParent && data.parent) {
          const allItems = await this.list(type);
          const parentExists = allItems.some((item: any) => item.id === data.parent);
          if (!parentExists) {
            throw new Error("Parent does not exist");
          }
        }

        const client = getClient();
        const { table } = getTable(type);
        const [result] = (await client.insert(table as any).values(data as any).returning()) as any[];
        return result;
      };
      return metadata.beforeWrite ? runInTransaction(write) : write();
    },''')
o=rep(o,'''      validate.validateOrThrow(type);
      const metadata = getTable(type) as any;
      if (metadata.writeSchema) data = metadata.writeSchema.partial().parse(data);
''','''      validate.validateOrThrow(type);
      const metadata = getTable(type) as any;
      const write = async () => {
      if (metadata.beforeWrite) {
        await metadata.beforeWrite({ operation: "update", id, values: data, client: getClient() as TransactionClient });
      }
      if (metadata.writeSchema) data = metadata.writeSchema.partial().parse(data);
''')
o=rep(o,'''        .where(eq(tableAny.id, id))
        .returning();
      return result || undefined;
    },

    async delete(''','''        .where(eq(tableAny.id, id))
        .returning();
      return result || undefined;
      };
      return metadata.beforeWrite ? runInTransaction(write) : write();
    },

    async delete(''')
open("server/storage/unified-options.ts","w").write(o)
