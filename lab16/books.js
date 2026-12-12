const { createHash } = require('node:crypto');
const Joi = require('joi');

const genres = ['роман', 'детектив', 'фантастика', 'приключения', 'поэзия', 'драма', 'повесть', 'сказка'];
const maxYear = new Date().getFullYear();
const year = Joi.number().integer().min(1).max(maxYear);
const isbnPattern = /^\d{13}$/;
const text = Joi.string().trim().min(1).max(160);
const isbn = Joi.string().pattern(isbnPattern).custom((value, helpers) => {
  return checkDigit(value.slice(0, 12)) === Number(value[12]) ? value : helpers.error('any.invalid');
});
const fields = {
  title: text, author: text, year,
  genre: Joi.string().trim().lowercase().valid(...genres),
  isbn,
  available: Joi.boolean(),
};
const required = Joi.object({ ...fields, title: text.required(), author: text.required(), year: year.required() });
const update = Joi.object(fields).min(1);
const query = Joi.object({
  author: text, year, yearFrom: year, yearTo: year,
  limit: Joi.number().integer().min(1).max(100), page: Joi.number().integer().min(1).max(100_000),
  sort: Joi.string().valid('title', '-title', 'author', '-author', 'year', '-year'), search: text,
});
const review = Joi.object({ rating: Joi.number().integer().min(1).max(5).required(), text: Joi.string().trim().min(1).max(1000).required() });
const account = {
  email: Joi.string().trim().lowercase().email({ tlds: false }).required(),
  password: Joi.string().min(8).max(128).required(),
};
const registration = Joi.object({ ...account, name: text.required() });
const login = Joi.object(account);
const id = Joi.number().integer().positive().required();
const authorSearch = Joi.object({ author: text.required() });
const format = Joi.object({ format: Joi.string().valid('csv', 'json').default('json') });
const recommendations = Joi.object({ genre: fields.genre.required(), limit: Joi.number().integer().min(1).max(100).default(10) });
const csvColumns = ['title', 'author', 'year', 'genre', 'isbn', 'available'];

function checkDigit(digits) {
  return (10 - [...digits].reduce((sum, digit, index) => sum + Number(digit) * (index % 2 ? 3 : 1), 0) % 10) % 10;
}

function isbnFromNumber(number) {
  const prefix = '978' + String(number).padStart(9, '0');
  return prefix + checkDigit(prefix);
}

function seedBooks(group, expert) {
  const classics = [
    ['Война и мир', 'Лев Толстой', 1869, 'роман'],
    ['Преступление и наказание', 'Фёдор Достоевский', 1866, 'роман'],
    ['Белая гвардия', 'Михаил Булгаков', 1925, 'роман'],
    ['Метель', 'Александр Пушкин', 1831, 'повесть'],
    ['Человек-амфибия', 'Александр Беляев', 1928, 'фантастика'],
  ];
  if (!expert) {
    return classics.map(([title, author, year, genre], index) => ({ id: index + 1, title, author, year, genre }));
  }
  const seed = createHash('sha256').update(group).digest().readUInt32BE() % 1_000_000;
  const starts = ['Город', 'Письма', 'Окна', 'Тени', 'Заметки', 'Поезда', 'Тайны', 'Огни', 'Дороги', 'Хроники'];
  const ends = ['на краю леса', 'в долине', 'у залива', 'прошлого лета', 'северного ветра', 'под снегом', 'над рекой', 'за перевалом', 'старого города', 'весеннего утра'];
  const names = ['Ирина Соколова', 'Павел Денисов', 'Анна Мельник', 'Вера Лебедева', 'Артём Орлов', 'Нина Морозова', 'Роман Волков', 'Лев Воронцов', 'Елена Рябова', 'Алексей Гринёв'];
  return Array.from({ length: 100 }, (_, index) => ({
    id: index + 1,
    title: starts[Math.floor(index / 10)] + ' ' + ends[index % 10],
    author: names[(index + Math.floor(index / 10) + seed) % names.length],
    year: 1900 + (seed + index * 17) % (maxYear - 1899),
    genre: genres[(seed + index) % genres.length],
    isbn: isbnFromNumber(seed * 100 + index),
    available: (seed + index) % 4 !== 0,
    reviews: [],
  }));
}

const normalize = (value) => String(value).trim().toLocaleLowerCase('ru');
function filterBooks(books, options) {
  const { author, year, yearFrom, yearTo, search, sort, page = 1, limit = page > 1 ? 10 : undefined } = options;
  const selected = books.filter((book) =>
    (!author || normalize(book.author).includes(normalize(author))) &&
    (!year || book.year === year) && (!yearFrom || book.year >= yearFrom) && (!yearTo || book.year <= yearTo) &&
    (!search || [book.title, book.author].some((entry) => normalize(entry).includes(normalize(search))))
  );
  if (sort) {
    const direction = sort.startsWith('-') ? -1 : 1;
    const field = sort.replace(/^-/, '');
    selected.sort((a, b) => direction * (field === 'year' ? a.year - b.year : a[field].localeCompare(b[field], 'ru')));
  }
  return limit ? selected.slice((page - 1) * limit, page * limit) : selected;
}

function bookStats(books) {
  const by = (field) => Object.fromEntries(books.reduce((counts, book) => {
    const key = book[field] ?? 'Без жанра';
    counts.set(key, (counts.get(key) ?? 0) + 1);
    return counts;
  }, new Map()));
  const years = books.map((book) => book.year);
  return {
    total: books.length, byAuthor: by('author'), byGenre: by('genre'),
    oldest: years.length ? years.reduce((a, b) => Math.min(a, b)) : null,
    newest: years.length ? years.reduce((a, b) => Math.max(a, b)) : null,
  };
}

module.exports = { required, update, query, review, registration, login, id, authorSearch, format, recommendations, csvColumns, isbnFromNumber, seedBooks, normalize, filterBooks, bookStats, genres };
