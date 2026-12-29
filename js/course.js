// Course shelf for media and communication students: links to free, legal sources.
import { $, el } from "./utils.js";

const SHELF = {
  "Constitution and media law": [
    ["Constitution of India", "Government of India", "https://legislative.gov.in/constitution-of-india/"],
    ["India Code (Acts)", "Government of India", "https://www.indiacode.nic.in/"],
    ["Press Council of India", "Norms and reports", "https://www.presscouncil.nic.in/"]
  ],
  "Media ethics and public opinion": [
    ["On Liberty", "John Stuart Mill", "https://www.gutenberg.org/ebooks/34901"],
    ["Areopagitica", "John Milton", "https://www.gutenberg.org/ebooks/608"],
    ["Public Opinion", "Walter Lippmann", "https://www.gutenberg.org/ebooks/6456"]
  ],
  "Study material": [["eGyanKosh", "IGNOU course units", "https://egyankosh.ac.in/"]]
};

const box = el("section");
box.append(el("h2", "", "Course books"));
for (const [topic, items] of Object.entries(SHELF)) {
  const row = el("div", "row-gap");
  for (const [title, by, url] of items) {
    const a = el("a", "btn alt sm", title);
    a.href = url; a.target = "_blank"; a.rel = "noopener"; a.title = by;
    row.append(a);
  }
  box.append(el("h3", "", topic), row);
}
$("#quickFilterChips").before(box);