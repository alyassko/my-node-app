const groups = /^ББМО-\d{2}-\d{2}$/;
const columns = { name: 'name', grade: 'grade', created_at: 'created_at', id: 'id' };

export function invalid(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

export function asInt(value, min, max, field) {
  if (!['string', 'number'].includes(typeof value) || !/^\d+$/.test(String(value)) ||
      !Number.isSafeInteger(Number(value)) || Number(value) < min || Number(value) > max) {
    throw invalid(field + ' должно быть целым числом от ' + min + ' до ' + max);
  }
  return Number(value);
}

export function groupName(value) {
  if (typeof value !== 'string' || !groups.test(value)) throw invalid('group_name должен иметь вид ББМО-XX-XX');
  return value;
}

function gradeValue(value) {
  if (!['string', 'number'].includes(typeof value) || !/^\d+(\.\d{1,2})?$/.test(String(value)) ||
      Number(value) > 5) throw invalid('grade должен быть числом от 0 до 5 (не больше двух знаков после точки)');
  return Number(value);
}

function student(data) {
  if (!data || Array.isArray(data) || typeof data !== 'object') throw invalid('Передайте данные студента');
  const name = typeof data.name === 'string' ? data.name.trim() : '';
  if (name.length < 2 || name.length > 100) throw invalid('name должен содержать от 2 до 100 символов');
  return {
    name, group_name: groupName(data.group_name), course: asInt(data.course, 1, 4, 'course'),
    grade: data.grade == null ? null : gradeValue(data.grade),
  };
}

export class StudentDAO {
  constructor(db) { this.db = db; }

  async create(data) {
    const values = student(data);
    const [result] = await this.db.execute(
      'INSERT INTO students (name,group_name,course,grade) VALUES (?,?,?,?)', Object.values(values),
    );
    return this.findById(result.insertId);
  }

  async findById(id) {
    const [rows] = await this.db.execute('SELECT * FROM students WHERE id=?', [asInt(id, 1, 2147483647, 'id')]);
    return rows[0] ?? null;
  }

  async findAll(options = {}) {
    const limit = asInt(options.limit ?? 10, 1, 100, 'limit');
    const offset = asInt(options.offset ?? 0, 0, 2147483647, 'offset');
    const sort = options.sort ?? 'id';
    if (typeof sort !== 'string') throw invalid('Недопустимая сортировка');
    const sortKey = sort.replace(/^-/, '');
    if (!Object.hasOwn(columns, sortKey)) throw invalid('Недопустимая сортировка');
    const direction = sort.startsWith('-') ? 'DESC' : 'ASC';
    const filters = [];
    const values = [];
    if (options.group_name !== undefined) { filters.push('group_name=?'); values.push(groupName(options.group_name)); }
    if (options.course !== undefined) { filters.push('course=?'); values.push(asInt(options.course, 1, 4, 'course')); }
    const min = options.grade_min === undefined ? undefined : gradeValue(options.grade_min);
    const max = options.grade_max === undefined ? undefined : gradeValue(options.grade_max);
    if (min !== undefined && max !== undefined && min > max) throw invalid('grade_min больше grade_max');
    if (min !== undefined) { filters.push('grade>=?'); values.push(min); }
    if (max !== undefined) { filters.push('grade<=?'); values.push(max); }
    const where = filters.length ? ' WHERE ' + filters.join(' AND ') : '';
    const [counts] = await this.db.execute('SELECT COUNT(*) AS total FROM students' + where, values);
    const order = ' ORDER BY ' + columns[sortKey] + ' ' + direction + ', id ASC';
    const [data] = await this.db.execute('SELECT * FROM students' + where + order + ' LIMIT ? OFFSET ?', [...values, limit, offset]);
    const total = counts[0].total;
    return { data, pagination: { total, limit, offset, page: Math.floor(offset / limit) + 1, pages: Math.ceil(total / limit) } };
  }

  async update(id, data) {
    const original = await this.findById(id);
    if (!original) return null;
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw invalid('Передайте данные студента');
    const values = student({ ...original, ...data });
    await this.db.execute('UPDATE students SET name=?, group_name=?, course=?, grade=? WHERE id=?', [...Object.values(values), original.id]);
    return this.findById(id);
  }

  async delete(id) {
    const [result] = await this.db.execute('DELETE FROM students WHERE id=?', [asInt(id, 1, 2147483647, 'id')]);
    return result.affectedRows === 1;
  }

  async search(query) {
    if (typeof query !== 'string' || query.trim().length < 1 || query.length > 100) throw invalid('Укажите часть имени');
    const [rows] = await this.db.execute('SELECT * FROM students WHERE LOCATE(?,name)>0 ORDER BY name,id', [query.trim()]);
    return rows;
  }

  async getStats() {
    const [[total]] = await this.db.query('SELECT COUNT(*) AS total, AVG(grade) AS averageGrade, MIN(grade) AS minGrade, MAX(grade) AS maxGrade FROM students');
    const [grouped] = await this.db.query('SELECT group_name AS item, COUNT(*) AS n FROM students GROUP BY group_name');
    const [courses] = await this.db.query('SELECT course AS item, COUNT(*) AS n FROM students GROUP BY course');
    const by = rows => Object.fromEntries(rows.map(row => [row.item, row.n]));
    return { ...total, byGroup: by(grouped), byCourse: by(courses) };
  }
}
