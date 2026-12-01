import { asInt, grade, groupName, invalid, searchTerm, studentData, studentId } from '../models/student.js';

export class StudentDAO {
  constructor(db, client) { this.collection = db.collection('students'); this.client = client; }

  async create(data) {
    const document = { ...studentData(data), created_at: new Date() };
    const { insertedId } = await this.collection.insertOne(document);
    return { ...document, _id: insertedId };
  }

  async findById(id) { return this.collection.findOne({ _id: studentId(id) }); }

  async findAll(options = {}) {
    const limit = asInt(options.limit ?? 10, 1, 100, 'limit');
    const offset = asInt(options.offset ?? 0, 0, 2147483647, 'offset');
    const sort = options.sort ?? '-created_at';
    const keys = ['name', 'grade', 'created_at', 'course'];
    if (typeof sort !== 'string' || !keys.includes(sort.replace(/^-/, ''))) throw invalid('Недопустимая сортировка');
    const order = { [sort.replace(/^-/, '')]: sort.startsWith('-') ? -1 : 1, _id: 1 };
    const filter = {};
    if (options.group_name !== undefined) filter.group_name = groupName(options.group_name);
    if (options.course !== undefined) filter.course = asInt(options.course, 1, 4, 'course');
    const min = options.grade_min === undefined ? undefined : grade(options.grade_min);
    const max = options.grade_max === undefined ? undefined : grade(options.grade_max);
    if (min !== undefined && max !== undefined && min > max) throw invalid('grade_min больше grade_max');
    if (min !== undefined || max !== undefined) {
      filter.grade = {};
      if (min !== undefined) filter.grade.$gte = min;
      if (max !== undefined) filter.grade.$lte = max;
    }
    const [total, data] = await Promise.all([
      this.collection.countDocuments(filter),
      this.collection.find(filter).sort(order).skip(offset).limit(limit).toArray(),
    ]);
    return { data, pagination: { total, limit, offset, pages: Math.ceil(total / limit) } };
  }

  async update(id, data) {
    return this.collection.findOneAndUpdate({ _id: studentId(id) }, { $set: studentData(data, true) }, { returnDocument: 'after' });
  }

  async delete(id) {
    return (await this.collection.deleteOne({ _id: studentId(id) })).deletedCount > 0;
  }

  async search(q) {
    const text = searchTerm(q);
    const filter = { $text: { $search: text, $language: 'russian' } };
    const [found, data] = await Promise.all([
      this.collection.countDocuments(filter),
      this.collection.find(filter, { projection: { score: { $meta: 'textScore' } } })
        .sort({ score: { $meta: 'textScore' }, _id: 1 }).limit(100).toArray(),
    ]);
    return { found, data };
  }

  async getStats() {
    const [row] = await this.collection.aggregate([
      { $facet: {
        summary: [{ $group: { _id: null, total: { $sum: 1 }, averageGrade: { $avg: '$grade' } } }],
        groups: [{ $group: { _id: '$group_name', n: { $sum: 1 } } }],
        courses: [{ $group: { _id: '$course', n: { $sum: 1 } } }],
      } },
    ]).toArray();
    const map = rows => Object.fromEntries(rows.map(item => [item._id, item.n]));
    return { total: row.summary[0]?.total ?? 0, averageGrade: row.summary[0]?.averageGrade ?? null,
      byGroup: map(row.groups), byCourse: map(row.courses) };
  }

  async batchCreate(data) {
    if (!Array.isArray(data) || !data.length || data.length > 100) throw invalid('Передайте 1–100 студентов');
    const items = data.map(values => ({ ...studentData(values), created_at: new Date() }));
    const session = this.client.startSession();
    try {
      return await session.withTransaction(async () => {
        const result = await this.collection.insertMany(items, { session, ordered: true });
        return { inserted: result.insertedCount, transaction: 'committed' };
      });
    } finally {
      await session.endSession();
    }
  }
}
