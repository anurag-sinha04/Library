// Pre-installed public-domain books (Project Gutenberg). They live in the app itself,
// so no Firestore writes are needed. Each entry holds the opening of the book; the reader
// tries to load the complete text from Project Gutenberg when it is opened (see reader.js).
const gb = id => `https://www.gutenberg.org/cache/epub/${id}/pg${id}.cover.medium.jpg`;

const RAW = [
  {
    gid: 1342, title: "Pride and Prejudice", author: "Jane Austen", genre: "Classic Fiction",
    synopsis: "Elizabeth Bennet and the proud Mr. Darcy in Regency England: a sharp comedy of manners, money and marriage.",
    text: `Chapter 1\n\nIt is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.\n\nHowever little known the feelings or views of such a man may be on his first entering a neighbourhood, this truth is so well fixed in the minds of the surrounding families, that he is considered the rightful property of some one or other of their daughters.\n\n"My dear Mr. Bennet," said his lady to him one day, "have you heard that Netherfield Park is let at last?"\n\nMr. Bennet replied that he had not.`
  },
  {
    gid: 11, title: "Alice's Adventures in Wonderland", author: "Lewis Carroll", genre: "Fantasy",
    synopsis: "Alice follows a White Rabbit down a hole and into a world where logic is turned upside down.",
    text: `Chapter I: Down the Rabbit-Hole\n\nAlice was beginning to get very tired of sitting by her sister on the bank, and of having nothing to do: once or twice she had peeped into the book her sister was reading, but it had no pictures or conversations in it, "and what is the use of a book," thought Alice "without pictures or conversations?"\n\nSo she was considering in her own mind (as well as she could, for the hot day made her feel very sleepy and stupid), whether the pleasure of making a daisy-chain would be worth the trouble of getting up and picking the daisies, when suddenly a White Rabbit with pink eyes ran close by her.`
  },
  {
    gid: 84, title: "Frankenstein; or, The Modern Prometheus", author: "Mary Wollstonecraft Shelley", genre: "Science Fiction",
    synopsis: "Victor Frankenstein creates life and then recoils from his creation: a founding work of science fiction.",
    text: `Letter 1\n\nTo Mrs. Saville, England.\n\nSt. Petersburgh, Dec. 11th, 17—.\n\nYou will rejoice to hear that no disaster has accompanied the commencement of an enterprise which you have regarded with such evil forebodings. I arrived here yesterday, and my first task is to assure my dear sister of my welfare and increasing confidence in the success of my undertaking.`
  },
  {
    gid: 1661, title: "The Adventures of Sherlock Holmes", author: "Arthur Conan Doyle", genre: "Mystery",
    synopsis: "Twelve stories featuring the detective Sherlock Holmes and Dr. Watson.",
    text: `A Scandal in Bohemia\n\nI.\n\nTo Sherlock Holmes she is always the woman. I have seldom heard him mention her under any other name. In his eyes she eclipses and predominates the whole of her sex. It was not that he felt any emotion akin to love for Irene Adler. All emotions, and that one particularly, were abhorrent to his cold, precise but admirably balanced mind.`
  },
  {
    gid: 2701, title: "Moby Dick; or, The Whale", author: "Herman Melville", genre: "Adventure",
    synopsis: "Ishmael joins Captain Ahab's obsessive hunt for the white whale.",
    text: `Chapter 1: Loomings\n\nCall me Ishmael. Some years ago—never mind how long precisely—having little or no money in my purse, and nothing particular to interest me on shore, I thought I would sail about a little and see the watery part of the world. It is a way I have of driving off the spleen and regulating the circulation.`
  },
  {
    gid: 345, title: "Dracula", author: "Bram Stoker", genre: "Horror",
    synopsis: "Jonathan Harker travels to Transylvania and meets Count Dracula. Told through diaries and letters.",
    text: `Chapter 1: Jonathan Harker's Journal\n\n3 May. Bistritz.—Left Munich at 8:35 P. M., on 1st May, arriving at Vienna early next morning; should have arrived at 6:46, but train was an hour late. Buda-Pesth seems a wonderful place, from the glimpse which I got of it from the train and the little I could walk through the streets.`
  },
  {
    gid: 132, title: "The Art of War", author: "Sun Tzu", genre: "Philosophy",
    synopsis: "The ancient Chinese treatise on strategy and leadership (Lionel Giles translation).",
    text: `Chapter I: Laying Plans\n\nSun Tzu said: The art of war is of vital importance to the State.\n\nIt is a matter of life and death, a road either to safety or to ruin. Hence it is a subject of inquiry which can on no account be neglected.`
  },
  {
    gid: 120, title: "Treasure Island", author: "Robert Louis Stevenson", genre: "Adventure",
    synopsis: "Young Jim Hawkins, a map, a mutinous crew and Long John Silver.",
    text: `Part One: The Old Buccaneer\n\nChapter 1: The Old Sea-dog at the "Admiral Benbow"\n\nSquire Trelawney, Dr. Livesey, and the rest of these gentlemen having asked me to write down the whole particulars about Treasure Island, from the beginning to the end, keeping nothing back but the bearings of the island, and that only because there is still treasure not yet lifted, I take up my pen in the year of grace 17__ and go back to the time when my father kept the Admiral Benbow inn and the brown old seaman with the sabre cut first took up his lodging under our roof.`
  },
  {
    gid: 5200, title: "Metamorphosis", author: "Franz Kafka", genre: "Classic Fiction",
    synopsis: "Gregor Samsa wakes one morning transformed into an enormous insect.",
    text: `I\n\nOne morning, when Gregor Samsa woke from troubled dreams, he found himself transformed in his bed into a horrible vermin. He lay on his armour-like back, and if he lifted his head a little he could see his brown belly, slightly domed and divided by arches into stiff sections.`
  },
  {
    gid: 98, title: "A Tale of Two Cities", author: "Charles Dickens", genre: "Historical Fiction",
    synopsis: "London and Paris before and during the French Revolution.",
    text: `Book the First: Recalled to Life\n\nChapter I: The Period\n\nIt was the best of times, it was the worst of times, it was the age of wisdom, it was the age of foolishness, it was the epoch of belief, it was the epoch of incredulity, it was the season of Light, it was the season of Darkness, it was the spring of hope, it was the winter of despair, we had everything before us, we had nothing before us, we were all going direct to Heaven, we were all going direct the other way.`
  },
  {
    gid: 1260, title: "Jane Eyre", author: "Charlotte Brontë", genre: "Classic Fiction",
    synopsis: "An orphaned governess finds love and a dark secret at Thornfield Hall.",
    text: `Chapter I\n\nThere was no possibility of taking a walk that day. We had been wandering, indeed, in the leafless shrubbery an hour in the morning; but since dinner (Mrs. Reed, when there was no company, dined early) the cold winter wind had brought with it clouds so sombre, and a rain so penetrating, that further out-door exercise was now out of the question.`
  },
  {
    gid: 35, title: "The Time Machine", author: "H. G. Wells", genre: "Science Fiction",
    synopsis: "A Victorian inventor travels to the year 802,701.",
    text: `I\n\nThe Time Traveller (for so it will be convenient to speak of him) was expounding a recondite matter to us. His grey eyes shone and twinkled, and his usually pale face was flushed and animated. The fire burned brightly, and the soft radiance of the incandescent lights in the lilies of silver caught the bubbles that flashed and passed in our glasses.`
  },
  {
    gid: 1400, title: "Great Expectations", author: "Charles Dickens", genre: "Classic Fiction",
    synopsis: "Pip, a young orphan, is given mysterious wealth and a chance to become a gentleman.",
    text: `Chapter I\n\nMy father's family name being Pirrip, and my Christian name Philip, my infant tongue could make of both names nothing longer or more explicit than Pip. So, I called myself Pip, and came to be called Pip.`
  }
];

const MORE = `1952|The Yellow Wallpaper|Charlotte Perkins Gilman
174|The Picture of Dorian Gray|Oscar Wilde
768|Wuthering Heights|Emily Brontë
161|Sense and Sensibility|Jane Austen
158|Emma|Jane Austen
105|Persuasion|Jane Austen
76|Adventures of Huckleberry Finn|Mark Twain
74|The Adventures of Tom Sawyer|Mark Twain
36|The War of the Worlds|H. G. Wells
5230|The Invisible Man|H. G. Wells
43|The Strange Case of Dr. Jekyll and Mr. Hyde|Robert Louis Stevenson
219|Heart of Darkness|Joseph Conrad
2600|War and Peace|Leo Tolstoy
1399|Anna Karenina|Leo Tolstoy
2554|Crime and Punishment|Fyodor Dostoevsky
1184|The Count of Monte Cristo|Alexandre Dumas
135|Les Misérables|Victor Hugo
996|Don Quixote|Miguel de Cervantes
1727|The Odyssey|Homer
2680|Meditations|Marcus Aurelius
1497|The Republic|Plato
1232|The Prince|Niccolò Machiavelli
205|Walden|Henry David Thoreau
46|A Christmas Carol|Charles Dickens
730|Oliver Twist|Charles Dickens
766|David Copperfield|Charles Dickens
236|The Jungle Book|Rudyard Kipling
215|The Call of the Wild|Jack London
113|The Secret Garden|Frances Hodgson Burnett
55|The Wonderful Wizard of Oz|L. Frank Baum
16|Peter Pan|J. M. Barrie
514|Little Women|Louisa May Alcott
45|Anne of Green Gables|L. M. Montgomery
103|Around the World in Eighty Days|Jules Verne
164|Twenty Thousand Leagues Under the Seas|Jules Verne`;
RAW.push(...MORE.split("\n").map(l => {
  const [gid, title, author] = l.trim().split("|");
  return { gid: Number(gid), title, author, genre: "Classics", synopsis: `${title} by ${author}. A public-domain classic.`, text: title };
}));

export const CATALOG = RAW.map(b => ({
  id: `pg-${b.gid}`,
  title: b.title,
  author: b.author,
  genre: b.genre,
  language: "English",
  format: "E-Book",
  coverUrl: gb(b.gid),
  synopsis: b.synopsis,
  digitalText: `${b.text}\n\n[This is the opening of the book. The full text is loaded from Project Gutenberg when your browser allows it.]`,
  gutenbergId: b.gid,
  sourceUrl: `https://www.gutenberg.org/ebooks/${b.gid}`,
  preinstalled: true,
  addedByHandle: "Project Gutenberg (public domain)",
  copies: 1, available: 1, unlimited: true,
  avgRating: 0, reviewCount: 0, waitlist: []
}));

// ---------- Browse the whole Project Gutenberg library (~70,000 public-domain books) ----------
// Uses the free Gutendex API. Nothing is stored; results are shown as normal book cards.
const GUTENDEX = "https://gutendex.com/books/";
const ownIds = new Set(CATALOG.map(b => b.id));

function fromGutendex(b) {
  const f = b.formats || {};
  const shelf = (b.bookshelves && b.bookshelves[0]) || (b.subjects && b.subjects[0]) || "Classic Literature";
  const author = b.authors && b.authors[0] ? b.authors[0].name.split(", ").reverse().join(" ") : "Unknown Author";
  const subjects = (b.subjects || []).slice(0, 4).join("; ");
  return {
    id: `pg-${b.id}`,
    title: String(b.title || "Untitled").slice(0, 120),
    author: author.slice(0, 80),
    genre: shelf.replace(/^Category:\s*/i, "").split("--")[0].trim().slice(0, 40),
    language: (b.languages && b.languages[0] || "en").toUpperCase(),
    format: "E-Book",
    coverUrl: gb(b.id),
    synopsis: `Public domain book from Project Gutenberg. ${subjects ? "Topics: " + subjects + "." : ""}`.slice(0, 500),
    digitalText: `${b.title}\nby ${author}\n\nLoading the full text from Project Gutenberg...`,
    gutenbergId: b.id,
    textUrl: f["text/plain; charset=utf-8"] || f["text/plain"] || "",
    sourceUrl: `https://www.gutenberg.org/ebooks/${b.id}`,
    preinstalled: true,
    addedByHandle: "Project Gutenberg (public domain)",
    copies: 1, available: 1, unlimited: true,
    avgRating: 0, reviewCount: 0, waitlist: []
  };
}

async function getJson(url, ms = 12000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

// Backup source: Open Library books that have a free full text on the Internet Archive.
async function openLibrarySearch(query, page = 1) {
  const q = query || "classic literature";
  const d = await getJson(`https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&has_fulltext=true&public_scan_b=true&fields=key,title,author_name,cover_i,ia,subject,language&limit=24&page=${page}`);
  const books = (d.docs || []).filter(x => x.ia && x.ia[0]).map(x => {
    const ia = x.ia[0];
    return {
      id: `ia-${ia}`,
      title: String(x.title || "Untitled").slice(0, 120),
      author: String((x.author_name && x.author_name[0]) || "Unknown Author").slice(0, 80),
      genre: String((x.subject && x.subject[0]) || "Public Domain").slice(0, 40),
      language: ((x.language && x.language[0]) || "eng").toUpperCase(),
      format: "E-Book",
      coverUrl: x.cover_i ? `https://covers.openlibrary.org/b/id/${x.cover_i}-M.jpg` : "",
      synopsis: "Free public-domain scan from the Internet Archive.",
      digitalText: `${x.title}\n\nLoading the full text from the Internet Archive...`,
      textUrl: `https://archive.org/download/${ia}/${ia}_djvu.txt`,
      sourceUrl: `https://archive.org/details/${ia}`,
      preinstalled: true,
      addedByHandle: "Internet Archive (public domain)",
      copies: 1, available: 1, unlimited: true,
      avgRating: 0, reviewCount: 0, waitlist: []
    };
  });
  const more = (d.numFound || 0) > page * 24;
  return { books, next: more ? `ol:${page + 1}` : "", count: d.numFound || 0, source: "Internet Archive" };
}

// Internet Archive's own search: fast, CORS-enabled, and carries the Project Gutenberg collection.
async function archiveSearch(query, page = 1) {
  const clean = String(query || "").replace(/["\\():]/g, " ").trim();
  const base = "mediatype:texts AND collection:gutenberg";
  const q = clean ? `${base} AND (title:(${clean}) OR creator:(${clean}))` : base;
  const d = await getJson(`https://archive.org/advancedsearch.php?q=${encodeURIComponent(q)}&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=subject&sort[]=downloads+desc&rows=24&page=${page}&output=json`, 8000);
  const r = d.response || {};
  const books = (r.docs || []).filter(x => x.identifier && x.title).map(x => {
    const id = x.identifier;
    const one = v => Array.isArray(v) ? v[0] : v;
    return {
      id: `ia-${id}`,
      title: String(one(x.title)).slice(0, 120),
      author: String(one(x.creator) || "Unknown Author").slice(0, 80),
      genre: String(one(x.subject) || "Public Domain").slice(0, 40),
      language: "EN",
      format: "E-Book",
      coverUrl: `https://archive.org/services/img/${id}`,
      synopsis: "Free public-domain book from the Internet Archive.",
      digitalText: `${one(x.title)}\n\nLoading the full text from the Internet Archive...`,
      textUrl: `https://archive.org/download/${id}/${id}_djvu.txt`,
      sourceUrl: `https://archive.org/details/${id}`,
      preinstalled: true,
      addedByHandle: "Internet Archive (public domain)",
      copies: 1, available: 1, unlimited: true,
      avgRating: 0, reviewCount: 0, waitlist: []
    };
  });
  const more = (r.numFound || 0) > page * 24;
  return { books, next: more ? `ia:${page + 1}` : "", count: r.numFound || 0, source: "Internet Archive" };
}

async function gutendexSearch(query, pageUrl) {
  const url = pageUrl || `${GUTENDEX}?copyright=false${query ? "&search=" + encodeURIComponent(query) : ""}`;
  if (!/^https:\/\/gutendex\.com\//.test(url)) throw new Error("bad url");
  const d = await getJson(url, 8000);
  if (!(d.results || []).length && !pageUrl) throw new Error("no results");
  return {
    books: d.results.filter(b => b.copyright !== true && !ownIds.has(`pg-${b.id}`)).map(fromGutendex),
    next: d.next || "",
    count: d.count || 0,
    source: "Project Gutenberg"
  };
}

const memo = new Map();

// query "" = most popular books. pageUrl = the `next` token from the previous call.
// The first page asks all sources at once and uses whichever answers first; later pages stay on that source.
export async function searchGutenberg(query = "", pageUrl = "") {
  const key = query + "|" + pageUrl;
  if (memo.has(key)) return memo.get(key);
  let res;
  if (pageUrl.startsWith("ia:")) res = await archiveSearch(query, parseInt(pageUrl.slice(3), 10) || 1);
  else if (pageUrl.startsWith("ol:")) res = await openLibrarySearch(query, parseInt(pageUrl.slice(3), 10) || 1);
  else if (pageUrl) res = await gutendexSearch(query, pageUrl);
  else {
    try {
      res = await Promise.any([gutendexSearch(query, ""), archiveSearch(query, 1), openLibrarySearch(query, 1)]);
    } catch (e) {
      const errs = (e && e.errors || []).map(x => x && x.message).filter(Boolean);
      throw new Error(errs[0] || "all sources unreachable");
    }
  }
  if (memo.size > 40) memo.clear();
  memo.set(key, res);
  return res;
}