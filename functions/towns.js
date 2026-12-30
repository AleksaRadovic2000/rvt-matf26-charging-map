const CYRILLIC_TO_LATIN = {
  а: "a", б: "b", в: "v", г: "g", д: "d", ђ: "dj", е: "e", ж: "z",
  з: "z", и: "i", ј: "j", к: "k", л: "l", љ: "lj", м: "m", н: "n",
  њ: "nj", о: "o", п: "p", р: "r", с: "s", т: "t", ћ: "c", у: "u",
  ф: "f", х: "h", ц: "c", ч: "c", џ: "dz", ш: "s", đ: "dj",
};

const MUNICIPALITY_LABELS = /\b(?:urban\s+municipality|municipality|gradska\s+opstina)\b/g;
const TOWN_ALIASES = new Map([
  ["belgrade", "beograd"],
  ["belgrad", "beograd"],
]);

export function normalizeTown(text) {
  if (typeof text !== "string") return "";

  const latin = text
    .toLowerCase()
    .replace(/[\p{Script=Cyrillic}đ]/gu, (letter) => CYRILLIC_TO_LATIN[letter] ?? letter);
  const town = latin
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(MUNICIPALITY_LABELS, " ")
    .trim()
    .replace(/\s+/g, " ");

  return TOWN_ALIASES.get(town) ?? town;
}

export function townFromAddress(address) {
  const townRaw = address?.Town;
  const town = normalizeTown(townRaw);

  // Omit the index key for chargers without a town. They still appear in a table scan.
  return town ? { town, townRaw } : {};
}
