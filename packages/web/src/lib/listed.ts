/** Words joined as prose: "A", "A and B", "A, B and C". */
export const listed = (words: readonly string[]) =>
  words.length < 3 ? words.join(" and ") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
