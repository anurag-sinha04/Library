// Study books on the front page: free, legal textbooks, filtered by subject.
import { $, el, colorFor } from "./utils.js";

const BOOKS = [
  ["Java", "Introduction to Programming Using Java", "David J. Eck", "https://math.hws.edu/javanotes/"],
  ["Java", "Think Java", "Allen Downey and Chris Mayfield", "https://greenteapress.com/wp/think-java-2e/"],
  ["Java", "The Java Tutorials", "Oracle", "https://docs.oracle.com/javase/tutorial/"],
  ["Chemistry", "Chemistry 2e", "OpenStax", "https://openstax.org/details/books/chemistry-2e"],
  ["Chemistry", "Organic Chemistry", "OpenStax", "https://openstax.org/details/books/organic-chemistry"],
  ["Science", "College Physics 2e", "OpenStax", "https://openstax.org/details/books/college-physics-2e"],
  ["Science", "Biology 2e", "OpenStax", "https://openstax.org/details/books/biology-2e"],
  ["Science", "University Physics Volume 1", "OpenStax", "https://openstax.org/details/books/university-physics-volume-1"]
];

const box = el("section"), chips = el("div", "chip-row"), grid = el("div", "grid compact");
function show(subject) {
  grid.replaceChildren(...BOOKS.filter(b => subject === "All" || b[0] === subject).map(([topic, title, by, url]) => {
    const card = el("article", "card"), cover = el("div", "cover"), body = el("div", "body"), row = el("div", "row");
    cover.style.backgroundColor = colorFor(title);
    cover.append(el("span", "", title), el("span", "cover-badge", topic));
    const open = el("a", "btn sm", "Read free");
    open.href = url; open.target = "_blank"; open.rel = "noopener";
    row.append(open);
    body.append(el("div", "meta", by), row);
    card.append(cover, body);
    return card;
  }));
}
for (const subject of ["All", "Science", "Java", "Chemistry"]) {
  const chip = el("button", subject === "All" ? "chip active" : "chip", subject);
  chip.type = "button";
  chip.onclick = () => { chips.querySelectorAll(".chip").forEach(c => c.classList.toggle("active", c === chip)); show(subject); };
  chips.append(chip);
}
box.append(el("h2", "", "Study books"), chips, grid);
$("#quickFilterChips").before(box);
show("All");