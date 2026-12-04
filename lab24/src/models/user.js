import { ObjectId } from 'mongodb';
import { schemas, validate } from '../validation.js';

const visible = { owner_id: 0, deleted_at: 0 };

function orderBy(sort, search) {
  if (sort) {
    const descending = sort.startsWith('-');
    return { [descending ? sort.slice(1) : sort]: descending ? -1 : 1, _id: 1 };
  }
  return search ? { score: { $meta: 'textScore' }, _id: 1 } : { created_at: -1, _id: 1 };
}

export class User {
  static collection(db) {
    return db.collection('users');
  }

  static async findAll(db, options = {}) {
    const { page = 1, limit = 10, group_name, course, age_min, age_max, search, sort } = options;
    const filter = { deleted_at: null };
    if (group_name) filter.group_name = group_name;
    if (course) filter.course = course;
    if (age_min !== undefined || age_max !== undefined) {
      filter.age = {
        ...(age_min === undefined ? {} : { $gte: age_min }),
        ...(age_max === undefined ? {} : { $lte: age_max }),
      };
    }
    if (search) filter.$text = { $search: search };
    const collection = this.collection(db);
    const projection = search ? { ...visible, score: { $meta: 'textScore' } } : visible;
    const [data, total] = await Promise.all([
      collection.find(filter, { projection }).sort(orderBy(sort, search))
        .skip((page - 1) * limit).limit(limit).toArray(),
      collection.countDocuments(filter),
    ]);
    return { data, pagination: { total, page, limit, pages: Math.ceil(total / limit) } };
  }

  static findById(db, id) {
    return this.collection(db).findOne({ _id: new ObjectId(id), deleted_at: null });
  }

  static findByEmail(db, email) {
    return this.collection(db).findOne({ email }, { projection: { _id: 1 } });
  }

  static async create(db, data, owner, group) {
    const profile = validate(schemas(group).user, data);
    const document = {
      ...profile, owner_id: new ObjectId(owner), created_at: new Date(), deleted_at: null,
    };
    const { insertedId } = await this.collection(db).insertOne(document);
    return { _id: insertedId, ...document };
  }

  static update(db, id, data, group) {
    const profile = validate(schemas(group).user, data);
    return this.collection(db).findOneAndUpdate(
      { _id: new ObjectId(id), deleted_at: null },
      { $set: profile, ...(profile.course === undefined ? { $unset: { course: '' } } : {}) },
      { returnDocument: 'after' },
    );
  }

  static delete(db, id) {
    return this.collection(db).findOneAndUpdate(
      { _id: new ObjectId(id), deleted_at: null },
      { $set: { deleted_at: new Date() } },
    );
  }

  static async stats(db) {
    const [result] = await this.collection(db).aggregate([
      { $match: { deleted_at: null } },
      { $facet: {
        totals: [{ $group: { _id: null, total: { $sum: 1 }, averageAge: { $avg: '$age' } } }],
        byGroup: [{ $group: { _id: '$group_name', count: { $sum: 1 } } }],
        byCourse: [
          { $match: { course: { $exists: true } } },
          { $group: { _id: '$course', count: { $sum: 1 } } },
        ],
      } },
    ]).toArray();
    const counts = (rows) => Object.fromEntries(rows.map((row) => [row._id, row.count]));
    return {
      total: result.totals[0]?.total ?? 0,
      averageAge: result.totals[0]?.averageAge ?? null,
      byGroup: counts(result.byGroup),
      byCourse: counts(result.byCourse),
    };
  }

  static exportRows(db) {
    return this.collection(db).find({ deleted_at: null }, { projection: visible }).sort({ _id: 1 });
  }
}
