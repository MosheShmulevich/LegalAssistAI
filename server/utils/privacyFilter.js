// Keep labels and legal context. Short account and plate numbers need a label
// because the same digit sequences can be fines, dates or case references.
const id = /((?:תעודת\s+זהות|ת\s*["'״׳.]?\s*ז\.?|מספר\s+זהות|israeli\s+id|id\s+number)\s*(?:שלי|מספר|מס['׳]?)?\s*[:#=-]?\s*)\d(?:[ -]?\d){4,8}(?!\d)/giu;
const account = /((?:(?:מספר|מס['׳]?)?\s*חשבון(?:\s+ה?בנק)?|ח["״]ן|(?:bank\s+)?account)(?:\s+(?:שלי|מספר|מס['׳]?|number|no\.?|is|הוא))*\s*[:#=-]?\s*)\d(?:[ /-]?\d){3,19}(?!\d)/giu;
const plate = /((?:מספר\s+(?:ה?רכב|רישוי|לוחית)|מס['׳]?\s+ה?רכב|לוחית(?:\s+ה?רישוי)?|רכב(?:\s+מספר)?|license\s+plate|vehicle\s+registration)(?:\s+(?:שלי|הוא|number))*\s*[:#=-]?\s*)\d(?:[ -]?\d){5,7}(?!\d)/giu;
const email = /[\w][\w.%+'-]{0,63}@[\w.-]+\.[a-z]{2,}/gi;
const phone = /(?<!\d)(?:\+?972[ .-]?(?:\(0\)[ .-]?)?|\(?0)(?:[57]\d|[23489])\)?[ .-]?\d{3}[ .-]?\d{4}(?!\d)/g;
const formattedPlate = /(?<![\d-])(?:\d{2}-\d{3}-\d{2}|\d{3}-\d{2}-\d{3})(?![\d-])/g;

function sanitizeQuestion(question) {
  return question
    .replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/[־‐‑–]/g, "-")
    .replace(email, "[דוא״ל]")
    .replace(account, "$1[חשבון]")
    .replace(id, "$1[מזהה]")
    .replace(plate, "$1[רישוי]")
    .replace(phone, "[טלפון]")
    .replace(formattedPlate, "[רישוי]")
    .replace(/(?<!\d)(?:\d{9}|\d{8}-\d|\d{3} \d{3} \d{3})(?!\d)/g, "[מזהה]")
    .trim();
}

module.exports = { sanitizeQuestion };
