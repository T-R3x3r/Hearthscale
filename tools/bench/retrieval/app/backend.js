let ctx;

export default {
  activate(context) {
    ctx = context;
  },
  tools: {
    async put({ documents }) {
      let passages = 0;
      for (const document of documents) passages += await ctx.index.put(document);
      return { passages };
    },
    async search({ query, limit }) {
      const start = Date.now();
      const hits = await ctx.index.search(query, limit);
      return {
        ms: Date.now() - start,
        hits: hits.map((h) => ({ source: h.source, page: h.page, score: h.score })),
      };
    },
  },
};
