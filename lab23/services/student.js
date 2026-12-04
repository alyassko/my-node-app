import { StudentDAO } from '../dao/student.js';
import { invalid } from '../models/student.js';

export function studentService(db, client) {
  const dao = new StudentDAO(db, client);
  const found = value => {
    if (value == null || value === false) throw invalid('Студент не найден', 404);
    return value;
  };
  return {
    list: options => dao.findAll(options),
    stats: () => dao.getStats(),
    search: query => dao.search(query),
    batch: data => dao.batchCreate(data),
    find: async id => found(await dao.findById(id)),
    create: data => dao.create(data),
    update: async (id, data) => found(await dao.update(id, data)),
    remove: async id => found(await dao.delete(id)),
  };
}
