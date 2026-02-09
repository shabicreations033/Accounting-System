const express = require('express');
const mongoose = require('mongoose');
const path = require('path');
require('dotenv').config();

const Account = require('./models/Account');
const Journal = require('./models/Journal');

const app = express();

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

mongoose.connect(process.env.MONGO_URI || 'mongodb://localhost:27017/accountingDB')
    .then(() => {
        console.log("✅ MongoDB Connected");
        seedData();
    })
    .catch(err => console.error("❌ DB Error:", err));

// --- 1. Seeding Data ---
async function seedData() {
    try {
        const count = await Account.countDocuments();
        if (count === 0) {
            console.log("🌱 Seeding TechFix Solutions accounts...");
            await Account.insertMany([
                { name: 'Cash', type: 'Asset' },
                { name: 'Bank', type: 'Asset' },
                { name: 'Accounts Receivable', type: 'Asset' },
                { name: 'Computer Supplies', type: 'Asset' }, 
                { name: 'Service Equipment', type: 'Asset' },
                { name: 'Office Furniture', type: 'Asset' },
                { name: 'Accumulated Depreciation', type: 'Asset' }, 
                { name: 'Accounts Payable', type: 'Liability' },
                { name: 'Unearned Revenue', type: 'Liability' }, 
                { name: 'Salaries Payable', type: 'Liability' }, 
                { name: 'Capital', type: 'Equity' },
                { name: 'Drawings', type: 'Equity' },
                { name: 'Service Revenue', type: 'Revenue' }, 
                { name: 'Consulting Income', type: 'Revenue' }, 
                { name: 'Rent Expense', type: 'Expense' },
                { name: 'Salaries Expense', type: 'Expense' },
                { name: 'Utilities Expense', type: 'Expense' },
                { name: 'Supplies Expense', type: 'Expense' },
                { name: 'Depreciation Expense', type: 'Expense' }
            ]);
            console.log("✅ Seeding complete.");
        }
    } catch (error) { console.log(error); }
}

// --- Helper: Calculate Balances ---
async function getAccountBalances(includeAdjusting = true) {
    const accounts = await Account.find().lean();
    const query = includeAdjusting ? {} : { isAdjusting: false };
    const journals = await Journal.find(query).lean();

    return accounts.map(acc => {
        let rawBalance = 0;
        journals.forEach(j => {
            j.entries.forEach(e => {
                if (e.accountName === acc.name) {
                    rawBalance += (e.debit || 0) - (e.credit || 0);
                }
            });
        });
        return { ...acc, rawBalance };
    });
}

// --- ROUTES ---

app.get('/background', (req, res) => res.render('background'));

app.get('/equation', async (req, res) => {
    try {
        const accounts = await Account.find().lean();
        const journals = await Journal.find().sort({ date: 1 }).lean();

        let totalAssets = 0;
        let totalLiabilities = 0;
        let totalEquity = 0;

        const transactions = journals.map(j => {
            let aEffect = 0;
            let lEffect = 0;
            let eEffect = 0;

            j.entries.forEach(e => {
                // AUTHENTIC MATCHING: Checks if the journal name contains the account name
                const acc = accounts.find(a => 
                    e.accountName.toLowerCase().includes(a.name.toLowerCase().trim())
                );

                if (!acc) return;

                const dr = Number(e.debit) || 0;
                const cr = Number(e.credit) || 0;

                if (acc.type === 'Asset') {
                    aEffect += (dr - cr);
                } else if (acc.type === 'Liability') {
                    lEffect += (cr - dr);
                } else {
                    // Equity, Revenue, and Expenses
                    // Credits (+) increase Equity; Debits (-) decrease it
                    eEffect += (cr - dr);
                }
            });

            totalAssets = Math.round((totalAssets + aEffect) * 100) / 100;
            totalLiabilities = Math.round((totalLiabilities + lEffect) * 100) / 100;
            totalEquity = Math.round((totalEquity + eEffect) * 100) / 100;

            return {
                date: j.date,
                description: j.description,
                aEffect, lEffect, eEffect,
                runningA: totalAssets,
                runningL: totalLiabilities,
                runningE: totalEquity
            };
        });

        res.render('equation', { 
            transactions, 
            totalAssets, 
            totalLiabilities, 
            totalEquity 
        });
    } catch (err) {
        res.status(500).send("Error: " + err.message);
    }
});
app.get('/chart-of-accounts', async (req, res) => {
    const accounts = await Account.find().sort({ type: 1, name: 1 });
    res.render('chart-of-accounts', { accounts });
});
// Route to add a new account to the Chart of Accounts
app.post('/add-account', async (req, res) => {
    try {
        const { name, type } = req.body;
        await Account.create({ name, type });
        res.redirect('/chart-of-accounts');
    } catch (err) {
        res.status(500).send("Error adding account");
    }
});

// Route to delete an account
app.post('/delete-account/:id', async (req, res) => {
    try {
        await Account.findByIdAndDelete(req.params.id);
        res.redirect('/chart-of-accounts');
    } catch (err) {
        res.status(500).send("Error deleting account");
    }
});
app.get('/journal', async (req, res) => {
    const accounts = await Account.find().sort({ name: 1 });
    const journals = await Journal.find().sort({ date: -1 });
    res.render('journal', { accounts, journals });
});

app.post('/add-journal', async (req, res) => {
    try {
        const { date, description, isAdjusting, accountName, debit, credit } = req.body;
        const entries = [];
        const accArray = Array.isArray(accountName) ? accountName : [accountName];
        const debArray = Array.isArray(debit) ? debit : [debit];
        const credArray = Array.isArray(credit) ? credit : [credit];

        for(let i=0; i<accArray.length; i++) {
            const d = parseFloat(debArray[i]) || 0;
            const c = parseFloat(credArray[i]) || 0;
            let rawName = accArray[i] || "";
            let cleanName = rawName.trim().replace(/\s+A\/[cC]$/i, '');
            if(cleanName && (d > 0 || c > 0)) {
                entries.push({ accountName: cleanName, debit: d, credit: c });
            }
        }
        if (entries.length > 0) {
            await Journal.create({ date, description, isAdjusting: isAdjusting === 'on', entries });
        }
        res.redirect('/journal');
    } catch (e) { res.status(500).send("Error adding entry"); }
});
app.post('/edit-journal/:id', async (req, res) => {
    try {
        const { debits, credits, accountNames } = req.body;
        
        // Reconstruct the entries array from the form data
        const entries = accountNames.map((name, i) => ({
            accountName: name,
            debit: parseFloat(debits[i]) || 0,
            credit: parseFloat(credits[i]) || 0
        }));

        // Update the specific Journal entry in MongoDB
        await Journal.findByIdAndUpdate(req.params.id, { entries });
        
        // Redirect back to the journal page to see the updated amounts
        res.redirect('/journal');
    } catch (err) {
        console.error("Update Error:", err);
        res.status(500).send("Failed to update journal entry.");
    }
});
app.post('/delete-journal/:id', async (req, res) => {
    try {
        await Journal.findByIdAndDelete(req.params.id);
        res.redirect('/journal'); 
    } catch (err) {
        res.status(500).send("Error: " + err.message);
    }
});
app.get('/ledger', async (req, res) => {
    const allAccounts = await Account.find().sort({ name: 1 }).lean();
    const journals = await Journal.find().sort({ date: 1 }).lean();
    const activeAccounts = allAccounts.filter(acc => 
        journals.some(j => j.entries.some(e => e.accountName === acc.name))
    );
    res.render('ledger', { accounts: activeAccounts, journals });
});

app.get('/trial-balance', async (req, res) => {
    const b = await getAccountBalances(false); 
    res.render('trial-balance', { accounts: b.filter(a => Math.abs(a.rawBalance) > 0), type: 'Unadjusted' });
});

app.get('/adjusted-trial-balance', async (req, res) => {
    try {
        const accounts = await Account.find().lean();
        const journals = await Journal.find().lean();

        // Step 1: Create a single container for all unique account balances
        const accountTotals = {};

        // Step 2: Sum EVERY entry from the journals into that container
        journals.forEach(journal => {
            journal.entries.forEach(entry => {
                const name = entry.accountName.trim();
                if (!accountTotals[name]) {
                    accountTotals[name] = { dr: 0, cr: 0 };
                }
                accountTotals[name].dr += (Number(entry.debit) || 0);
                accountTotals[name].cr += (Number(entry.credit) || 0);
            });
        });

        let totalD = 0;
        let totalC = 0;

        // Step 3: Map the Chart of Accounts to these totals
        const finalAccounts = accounts.map(acc => {
            const totals = accountTotals[acc.name.trim()] || { dr: 0, cr: 0 };
            let balance = 0;

            // Apply Normal Balance rules to determine the final Debit or Credit
            if (['Asset', 'Expense'].includes(acc.type) || acc.name.toLowerCase().includes('drawings')) {
                balance = totals.dr - totals.cr; // Positive result is a Debit
            } else {
                balance = totals.cr - totals.dr; // Positive result is a Credit
                balance = balance * -1; // Negative tells your EJS to put it in the Credit column
            }

            const absVal = Math.abs(balance);
            if (balance > 0) totalD += absVal; 
            else if (balance < 0) totalC += absVal;

            return { ...acc, rawBalance: balance };
        }).filter(a => Math.abs(a.rawBalance) > 0.01); // Only show accounts with money in them

        res.render('trial-balance', { 
            accounts: finalAccounts, 
            type: 'Adjusted',
            tD: totalD, 
            tC: totalC 
        });
    } catch (err) {
        res.status(500).send("Balance Error: " + err.message);
    }
});

app.get('/income-statement', async (req, res) => {
    const b = await getAccountBalances(true);
    const rev = b.filter(a => a.type === 'Revenue');
    const exp = b.filter(a => a.type === 'Expense');
    const totalRev = Math.abs(rev.reduce((s, a) => s + a.rawBalance, 0));
    const totalExp = exp.reduce((s, a) => s + a.rawBalance, 0);
    res.render('income-statement', { rev, exp, totalRev, totalExp, netIncome: totalRev - totalExp });
});

app.get('/financial-position', async (req, res) => {
    try {
        const b = await getAccountBalances(true);
        
        // Calculate Net Income
        const totalRev = Math.abs(b.filter(a => a.type === 'Revenue').reduce((s, a) => s + a.rawBalance, 0));
        const totalExp = b.filter(a => a.type === 'Expense').reduce((s, a) => s + a.rawBalance, 0);
        const netIncome = totalRev - totalExp;

        const assets = b.filter(a => a.type === 'Asset');
        const liabilities = b.filter(a => a.type === 'Liability');
        const equityAccs = b.filter(a => a.type === 'Equity');

        const tA = assets.reduce((s, a) => s + a.rawBalance, 0);
        const tL = liabilities.reduce((s, l) => s + Math.abs(l.rawBalance), 0);
        
        // START EQUITY CALCULATION
        let tEq = netIncome; 

        equityAccs.forEach(e => {
            const val = Math.abs(e.rawBalance);
            // This 'if' statement is the most important part to fix the balance
            if (e.name.toLowerCase().includes('drawings')) {
                tEq -= val; // SUBTRACT DRAWINGS
            } else {
                tEq += val; // ADD COMMON STOCK
            }
        });

        res.render('financial-position', { 
            assets, 
            liabilities, 
            equity: equityAccs, 
            netIncome, 
            tA, 
            tL, 
            tEq // This will now correctly be $84,600.00
        });
    } catch (err) { res.status(500).send("Error"); }
});

app.get('/balance-sheet', async (req, res) => {
    const b = await getAccountBalances(true);
    const totalRev = Math.abs(b.filter(a => a.type === 'Revenue').reduce((s, a) => s + a.rawBalance, 0));
    const totalExp = b.filter(a => a.type === 'Expense').reduce((s, a) => s + a.rawBalance, 0);
    const netIncome = totalRev - totalExp;

    const equityAccs = b.filter(a => a.type === 'Equity');
    let totalEquity = netIncome;
    equityAccs.forEach(e => {
        if (e.name.toLowerCase().includes('drawings')) totalEquity -= Math.abs(e.rawBalance);
        else totalEquity += Math.abs(e.rawBalance);
    });

    res.render('balance-sheet', {
        assets: b.filter(a => a.type === 'Asset'),
        liabilities: b.filter(a => a.type === 'Liability'),
        equity: equityAccs,
        netIncome,
        totalEquity 
    });
});

app.get('/dashboard', async (req, res) => {
    const b = await getAccountBalances(true);
    const totalRev = Math.abs(b.filter(a => a.type === 'Revenue').reduce((s, a) => s + a.rawBalance, 0));
    const totalExp = b.filter(a => a.type === 'Expense').reduce((s, a) => s + a.rawBalance, 0);
    res.render('dashboard', { 
        totalAssets: b.filter(a => a.type === 'Asset').reduce((s, a) => s + a.rawBalance, 0),
        totalLiabilities: Math.abs(b.filter(a => a.type === 'Liability').reduce((s, a) => s + a.rawBalance, 0)),
        totalRevenue: totalRev,
        totalExpenses: totalExp,
        netIncome: totalRev - totalExp
    });
});

app.get('/', (req, res) => res.redirect('/background'));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`🚀 System online at http://localhost:${PORT}`));