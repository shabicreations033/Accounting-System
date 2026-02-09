const mongoose = require('mongoose');

const journalSchema = new mongoose.Schema({
    date: { type: Date, required: true },
    description: String,
    isAdjusting: { type: Boolean, default: false },
    entries: [{
        accountName: String,
        debit: { type: Number, default: 0 },
        credit: { type: Number, default: 0 }
    }]
});

module.exports = mongoose.model('Journal', journalSchema);