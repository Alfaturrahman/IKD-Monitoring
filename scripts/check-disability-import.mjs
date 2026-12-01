import assert from 'node:assert/strict'
import readXlsxFile from 'read-excel-file/node'

const file = process.argv[2]
assert(file, 'Usage: node scripts/check-disability-import.mjs <file.xlsx>')

const sheets = await readXlsxFile(file)
const rows = (sheets.find(({ sheet }) => sheet.toUpperCase() === 'SAGULUNG') ?? sheets[0])?.data ?? []
const normalize = (value) => String(value ?? '').trim().toLowerCase()
const headerIndex = rows.findIndex((row) => ['nama', 'nik', 'ragam disabilitas'].every((header) => row.some((cell) => normalize(cell) === header)))
assert(headerIndex >= 0, 'Header data disabilitas tidak ditemukan')

const headers = rows[headerIndex].map(normalize)
const required = ['nama', 'nik', 'tempat lahir', 'tgl lahir', 'jenis kelamin', 'alamat', 'ragam disabilitas']
assert(required.every((header) => headers.includes(header)), 'Kolom data disabilitas tidak lengkap')

const records = rows.slice(headerIndex + 1).filter((row) => String(row[headers.indexOf('nama')] ?? '').trim())
assert(records.length > 0, 'Tidak ada data yang dapat diimpor')
console.log(`${records.length} data siap diimpor dari baris header ${headerIndex + 1}.`)
