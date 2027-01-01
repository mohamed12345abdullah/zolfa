
const mongoose = require("mongoose");
const { Schema } = mongoose;
const { sanitizeStringsPlugin } = require("../utils/sanitize");

const guestSchema = new Schema({
    ip: {
        type: String,
        required: true,
        unique: true
    },
    views:[{
        page: {
            type: String,
        },
        count: {
            type: Number,
            default: 1
        }
    }]
});

guestSchema.plugin(sanitizeStringsPlugin);

const Guest = mongoose.model("Guest", guestSchema);

module.exports = Guest;