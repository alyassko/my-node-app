const { main, reportStartError } = require('./http-server');

main(true).catch(reportStartError);
