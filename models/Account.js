const mongoose = require('mongoose');

const accountSchema = new mongoose.Schema({
    name: { type: String, required: true },
    type: { type: String, required: true },
    subType: String
});

module.exports = mongoose.model('Account', accountSchema);