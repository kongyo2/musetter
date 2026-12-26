const RESERVED =
  "admin ads api apple-icon.png bookmarks comment contact cookies download embed explore hashtag help home i icon.png lists maintenance messages notifications post privacy search settings shop terms wallet coins trends premium analytics login signup register compose about status jobs faq support verify reset-password recover invite developers downloads tos guidelines".split(
    " ",
  );

export const isReservedPath = (name: string) => RESERVED.includes(name.toLowerCase());
