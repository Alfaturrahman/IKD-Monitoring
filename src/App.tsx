import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import readXlsxFile from 'read-excel-file/browser'
import './App.css'

type Page = 'dashboard' | 'kunjungan' | 'verifikasi' | 'tugas' | 'disabilitas' | 'lansia' | 'pemohon' | 'proses' | 'hasil' | 'kepuasan' | 'laporan'
type Status = 'Menunggu' | 'Dalam Proses' | 'Selesai'
type Applicant = { id:number; name:string; nikMasked:string; village:string; service:string; date:string; status:Status }
type VisitStatus = 'Menunggu Verifikasi' | 'Dijadwalkan' | 'Ditolak' | 'Selesai'
type Visit = { id:number; name:string; nikMasked:string; age:number; category:string; address:string; village:string; companion:string; phoneMasked:string; note:string; schedule:string; officer:string; status:VisitStatus }
type DisabilityPerson = { id:number; name:string; nikMasked:string; birthPlace:string; birthDate:string; gender:string; address:string; disability:string }
type DisabilityImport = Omit<DisabilityPerson,'id'|'nikMasked'> & { nik:string }
type ElderlyPerson = { id:number; name:string; nikMasked:string; address:string; birthDate:string; age:number|null; gender:string; phoneMasked:string; healthNotes:string }
type ElderlyImport = Omit<ElderlyPerson,'id'|'nikMasked'|'phoneMasked'> & { nik:string; phone:string }

const initialApplicants: Applicant[] = []
const initialVisits:Visit[]=[]
const menu:{id:Page;label:string;icon:string}[] = [
  {id:'dashboard',label:'Dashboard',icon:'grid'},{id:'pemohon',label:'Data Pemohon',icon:'users'},
  {id:'proses',label:'Dalam Proses',icon:'clock'},{id:'hasil',label:'Hasil Pelayanan',icon:'check'},
  {id:'kunjungan',label:'Jemput Bola IKD',icon:'home'},{id:'verifikasi',label:'Verifikasi Kunjungan',icon:'shield'},
  {id:'tugas',label:'Tugas Kunjungan',icon:'clock'},
  {id:'disabilitas',label:'Data Disabilitas',icon:'users'},
  {id:'lansia',label:'Data Lansia',icon:'heart'},
  {id:'kepuasan',label:'Kepuasan',icon:'heart'},{id:'laporan',label:'Laporan',icon:'chart'},
]

function Icon({name,size=22}:{name:string;size?:number}) {
  const paths:Record<string,React.ReactNode>={
    home:<><path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v10h13V10M9 20v-6h6v6"/></>,
    grid:<><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/></>,
    users:<><circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 4v2"/></>,
    clock:<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,check:<><circle cx="12" cy="12" r="9"/><path d="m8 12 2.5 2.5L16 9"/></>,
    heart:<path d="M12 20S4 16 4 9.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.5C20 16 12 20 12 20Z"/>,
    chart:<><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></>,plus:<path d="M12 5v14M5 12h14"/>,
    search:<><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></>,download:<><path d="M12 3v12m0 0 4-4m-4 4-4-4M5 21h14"/></>,
    upload:<><path d="M12 16V4m0 0 4 4m-4-4-4 4M5 21h14"/></>,
    menu:<path d="M4 7h16M4 12h16M4 17h16"/>,close:<path d="m6 6 12 12M18 6 6 18"/>,arrow:<path d="m9 18 6-6-6-6"/>,
    shield:<><path d="M12 3 5 6v5c0 4.5 2.8 8 7 10 4.2-2 7-5.5 7-10V6l-7-3Z"/><path d="m9 12 2 2 4-4"/></>,
  }
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}
const niceDate=(date:string)=>new Intl.DateTimeFormat('id-ID',{day:'2-digit',month:'short',year:'numeric'}).format(new Date(`${date}T00:00:00`))

export default function App(){
  const [authenticated,setAuthenticated]=useState<boolean|null>(null)
  const [page,setPage]=useState<Page>('dashboard'),[applicants,setApplicants]=useState(initialApplicants)
  const [visits,setVisits]=useState(initialVisits)
  const [disabilities,setDisabilities]=useState<DisabilityPerson[]>([])
  const [elderly,setElderly]=useState<ElderlyPerson[]>([])
  const [query,setQuery]=useState(''),[period,setPeriod]=useState('Bulan Ini'),[mobileMenu,setMobileMenu]=useState(false)
  const [modal,setModal]=useState(false),[notice,setNotice]=useState('')
  useEffect(()=>{fetch('/api/auth/me').then(response=>response.json()).then(result=>setAuthenticated(Boolean(result.authenticated))).catch(()=>setAuthenticated(false))},[])
  useEffect(()=>{if(!authenticated)return;let active=true;const load=async()=>{const responses=await Promise.all([fetch('/api/applicants'),fetch('/api/visits'),fetch('/api/disabilities'),fetch('/api/elderly')]);const results=await Promise.all(responses.map(response=>response.ok?response.json():Promise.reject(new Error())));if(active){setApplicants(results[0].records);setVisits(results[1].records);setDisabilities(results[2].records);setElderly(results[3].records)}};void load().catch(()=>setNotice('Data layanan gagal dimuat.'));const events=new EventSource('/api/events');events.onmessage=event=>{const message=JSON.parse(event.data);if(message.type!=='connected')void load()};return()=>{active=false;events.close()}},[authenticated])
  const filtered=useMemo(()=>applicants.filter(a=>`${a.name} ${a.nikMasked} ${a.village} ${a.service}`.toLowerCase().includes(query.toLowerCase())),[applicants,query])
  const changePage=(next:Page)=>{setPage(next);setMobileMenu(false);setQuery('')}
  async function addApplicant(e:FormEvent<HTMLFormElement>){
    e.preventDefault();const data=new FormData(e.currentTarget),nik=String(data.get('nik'))
    if(!/^\d{16}$/.test(nik)){setNotice('NIK wajib berisi 16 digit.');return}
    const response=await fetch('/api/applicants',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:data.get('name'),nik,village:data.get('village'),service:data.get('service')})})
    const result=await response.json();if(!response.ok){setNotice(result.error||'Permohonan gagal disimpan.');return}
    setApplicants(current=>[result.record,...current]);setModal(false);setNotice('Permohonan berhasil diregistrasi.');setTimeout(()=>setNotice(''),3500)
  }
  function exportCsv(){
    const rows=[['Nama','NIK Tersamarkan','Kelurahan','Layanan','Tanggal','Status'],...applicants.map(a=>[a.name,a.nikMasked,a.village,a.service,a.date,a.status])]
    const csv=rows.map(r=>r.map(v=>`"${String(v).replaceAll('"','""')}"`).join(',')).join('\n'),link=document.createElement('a')
    link.href=URL.createObjectURL(new Blob([`\uFEFF${csv}`],{type:'text/csv;charset=utf-8'}));link.download=`laporan-ikd-sagulung-${new Date().toISOString().slice(0,10)}.csv`;link.click();URL.revokeObjectURL(link.href)
  }
  const statusFilter:Partial<Record<Page,Status>>={proses:'Dalam Proses',hasil:'Selesai'}
  const listData=statusFilter[page]?filtered.filter(a=>a.status===statusFilter[page]):filtered
  if(authenticated===null)return <main className="login-loading">Memeriksa sesi aman...</main>
  if(!authenticated)return <Login onLogin={()=>setAuthenticated(true)}/>
  const logout=async()=>{await fetch('/api/auth/logout',{method:'POST'});setAuthenticated(false);setApplicants([]);setVisits([]);setDisabilities([]);setElderly([])}
  return <div className="app-shell">
    <aside className={`sidebar ${mobileMenu?'open':''}`}><div className="brand"><div className="brand-mark"><Icon name="home" size={28}/></div><div><strong>RAMAH IKD</strong><span>Kecamatan Sagulung</span></div></div>
      <nav aria-label="Navigasi utama"><p>MENU UTAMA</p>{menu.map(i=><button key={i.id} className={page===i.id?'active':''} onClick={()=>changePage(i.id)}><Icon name={i.icon}/><span>{i.label}</span></button>)}</nav>
      <div className="security-note"><Icon name="shield"/><div><strong>Akses Terbatas</strong><span>Khusus petugas berwenang</span></div></div>
    </aside>{mobileMenu&&<button className="backdrop" aria-label="Tutup menu" onClick={()=>setMobileMenu(false)}/>} 
    <main><header className="topbar"><button className="menu-button" onClick={()=>setMobileMenu(true)} aria-label="Buka menu"><Icon name="menu"/></button><div><p>Sistem Monitoring Pelayanan IKD</p><strong>Kecamatan Sagulung</strong></div><div className="user"><span>AD</span><div><strong>Administrator</strong><small>Operator Kecamatan</small></div><button className="logout-button" onClick={()=>{void logout()}}>Keluar</button></div></header>
      {notice&&<div className={`toast ${notice.includes('wajib')?'error':''}`}>{notice}</div>}
      {page==='dashboard'?<Dashboard period={period} setPeriod={setPeriod} applicants={applicants} disabilities={disabilities} elderly={elderly} changePage={changePage} openModal={()=>setModal(true)}/>:<PageContent page={page} data={listData} query={query} setQuery={setQuery} applicants={applicants} setApplicants={setApplicants} visits={visits} setVisits={setVisits} disabilities={disabilities} setDisabilities={setDisabilities} elderly={elderly} setElderly={setElderly} openModal={()=>setModal(true)} exportCsv={exportCsv} notify={setNotice}/>}
      <footer><div className="footer-brand"><Icon name="home"/><strong>RAMAH IKD</strong></div><p>Layanan Kependudukan Kecamatan Sagulung</p><span>Dashboard internal • Data terlindungi • 2026</span></footer>
    </main>
    {modal&&<div className="modal-wrap"><button className="modal-backdrop" aria-label="Tutup" onClick={()=>setModal(false)}/><form className="modal" onSubmit={addApplicant}><div className="modal-head"><div><span>REGISTRASI BARU</span><h2>Tambah Pemohon</h2></div><button type="button" onClick={()=>setModal(false)} aria-label="Tutup"><Icon name="close"/></button></div>
      <label>Nama lengkap<input name="name" required minLength={3} placeholder="Sesuai KTP"/></label><label>NIK<input name="nik" required inputMode="numeric" maxLength={16} placeholder="16 digit NIK"/></label>
      <label>Kelurahan<select name="village"><option>Sagulung Kota</option><option>Sei Langkai</option><option>Sei Pelunggut</option><option>Sei Lekop</option><option>Sei Binti</option><option>Tembesi</option></select></label>
      <label>Jenis layanan<select name="service"><option>Aktivasi IKD</option><option>Pemulihan Akun IKD</option><option>Perubahan Perangkat</option><option>Konsultasi IKD</option></select></label>
      <p className="privacy"><Icon name="shield" size={18}/>Data pribadi hanya digunakan untuk pelayanan kependudukan.</p><div className="modal-actions"><button type="button" className="button secondary" onClick={()=>setModal(false)}>Batal</button><button className="button primary">Simpan Permohonan</button></div>
    </form></div>}
  </div>
}

function Login({onLogin}:{onLogin:()=>void}){
  const [error,setError]=useState('')
  const [loading,setLoading]=useState(false)
  async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();setLoading(true);setError('');const data=new FormData(e.currentTarget);try{const response=await fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:data.get('username'),password:data.get('password')})});const result=await response.json();if(!response.ok)throw new Error(result.error||'Login gagal.');onLogin()}catch(problem){setError(problem instanceof Error?problem.message:'Login gagal.')}finally{setLoading(false)}}
  return <main className="login-page"><section className="login-panel"><div className="login-brand"><div className="login-government-logo"><img src="/images/logo-pemko-batam.png" alt="Logo Pemerintah Kota Batam"/></div><div><strong>RAMAH IKD</strong><span>Kecamatan Sagulung</span></div></div><div className="login-copy"><span>PORTAL INTERNAL PEGAWAI</span><h1>Pelayanan dekat,<br/>data tetap terjaga.</h1><p>Monitoring Pelayanan IKD dan Respon Kunjungan Rumah (Ramah IKD) untuk Penyandang Disabilitas, Lanjut Usia dan Berkebutuhan Khusus.</p><div className="login-security"><Icon name="shield"/><div><strong>Akses terbatas</strong><small>Khusus untuk petugas Kecamatan Sagulung.</small></div></div></div></section><section className="login-form-wrap"><form className="login-form" onSubmit={submit}><span>MASUK KE SISTEM</span><h2>Selamat datang</h2><p>Gunakan akun pegawai untuk melanjutkan.</p>{error&&<div className="login-error">{error}</div>}<label>Username<input name="username" required autoComplete="username" placeholder="Masukkan username"/></label><label>Password<input name="password" type="password" required autoComplete="current-password" placeholder="Masukkan password"/></label><button className="button primary" disabled={loading}>{loading?'Memeriksa...':'Masuk ke Dashboard'}</button><small className="login-help">Gunakan akun operator yang telah terdaftar.</small></form></section></main>
}

function Dashboard({period,setPeriod,applicants,disabilities,elderly,changePage,openModal}:{period:string;setPeriod:(v:string)=>void;applicants:Applicant[];disabilities:DisabilityPerson[];elderly:ElderlyPerson[];changePage:(p:Page)=>void;openModal:()=>void}){
  const [now]=useState(()=>new Date())
  const periodApplicants=applicants.filter(item=>{const date=new Date(`${item.date}T00:00:00`);return period==='Hari Ini'?date.toDateString()===now.toDateString():period==='Bulan Ini'?date.getFullYear()===now.getFullYear()&&date.getMonth()===now.getMonth():date.getFullYear()===now.getFullYear()})
  const process=periodApplicants.filter(item=>item.status==='Dalam Proses').length,done=periodApplicants.filter(item=>item.status==='Selesai').length,rate=periodApplicants.length?Math.round(done/periodApplicants.length*100):0
  const today=new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'long',year:'numeric'}).format(now)
  return <div className="content"><section className="hero"><div><span className="eyebrow">DASHBOARD PELAYANAN</span><h1>Selamat datang, Admin.</h1><p>Pantau layanan IKD Kecamatan Sagulung secara ringkas dan akurat.</p></div><div className="hero-side"><span><i/> Sistem aktif</span><strong>{today}</strong></div></section>
    <div className="period-row"><div><span>Periode data</span><div className="segmented">{['Hari Ini','Bulan Ini','Tahun Ini'].map(p=><button className={period===p?'active':''} onClick={()=>setPeriod(p)} key={p}>{p}</button>)}</div></div><button className="button primary" onClick={openModal}><Icon name="plus"/>Registrasi Pemohon</button></div>
    <section className="stat-grid"><Stat icon="users" value={String(periodApplicants.length)} label="Jumlah Pemohon" tone="blue" note={`Periode ${period.toLowerCase()}`}/><Stat icon="clock" value={String(process)} label="Dalam Proses" tone="amber" note={`${periodApplicants.length?Math.round(process/periodApplicants.length*100):0}% dari total pemohon`}/><Stat icon="check" value={String(done)} label="Pelayanan Selesai" tone="green" note={`${rate}% tingkat penyelesaian`}/><Stat icon="heart" value="-" label="Kepuasan Masyarakat" tone="violet" note="Belum ada respons survei"/></section>
    <section className="population-grid"><button className="card population-card" onClick={()=>changePage('lansia')}><div className="stat-icon violet"><Icon name="heart"/></div><div><span>DATA LANSIA</span><strong>{elderly.length}</strong><small>Warga terdaftar</small></div><Icon name="arrow" size={19}/></button><button className="card population-card" onClick={()=>changePage('disabilitas')}><div className="stat-icon blue"><Icon name="users"/></div><div><span>DATA DISABILITAS</span><strong>{disabilities.length}</strong><small>Warga terdaftar</small></div><Icon name="arrow" size={19}/></button></section>
    <section className="dashboard-grid"><div className="card chart-card"><CardTitle eyebrow="STATISTIK BULANAN" title="Kinerja Pelayanan IKD" action="Lihat laporan" onClick={()=>changePage('laporan')}/><BarChart applicants={applicants} now={now}/></div><div className="card target-card"><CardTitle eyebrow="TARGET PENYELESAIAN" title={`Capaian ${period}`}/><div className="progress-ring" style={{background:`conic-gradient(var(--green) 0 ${rate}%,#e7eeeb ${rate}%)`}}><div><strong>{rate}%</strong><span>Tercapai</span></div></div><p><b>{done}</b> dari {periodApplicants.length} permohonan selesai</p><div className="legend"><span><i className="done"/>Selesai</span><span><i/>Tersisa</span></div></div></section>
    <section className="card recent-card"><CardTitle eyebrow="AKTIVITAS TERKINI" title="Permohonan Terbaru" action="Lihat semua" onClick={()=>changePage('pemohon')}/><ApplicantTable data={applicants.slice(0,5)}/></section>
  </div>
}
function Stat({icon,value,label,tone,note}:{icon:string;value:string;label:string;tone:string;note:string}){return <article className={`stat ${tone}`}><div className="stat-icon"><Icon name={icon}/></div><div><strong>{value}</strong><span>{label}</span><small>{note}</small></div></article>}
function CardTitle({eyebrow,title,action,onClick}:{eyebrow:string;title:string;action?:string;onClick?:()=>void}){return <div className="card-title"><div><span>{eyebrow}</span><h2>{title}</h2></div>{action&&<button onClick={onClick}>{action}<Icon name="arrow" size={17}/></button>}</div>}
function monthlyData(applicants:Applicant[],now:Date){return Array.from({length:6},(_,index)=>{const date=new Date(now.getFullYear(),now.getMonth()-(5-index),1),key=`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}`,items=applicants.filter(item=>item.date.startsWith(key));return [`${new Intl.DateTimeFormat('id-ID',{month:'short'}).format(date)} ${String(date.getFullYear()).slice(-2)}`,items.length,items.filter(item=>item.status==='Selesai').length] as const})}
function BarChart({applicants,now}:{applicants:Applicant[];now:Date}){const data=monthlyData(applicants,now),max=Math.max(1,...data.map(([,total])=>total));return <div className="chart-wrap"><div className="chart"><div className="chart-y"><span>{max}</span><span>{Math.round(max*.75)}</span><span>{Math.round(max*.5)}</span><span>{Math.round(max*.25)}</span><span>0</span></div><div className="bars">{data.map(([month,total,done])=><div className="bar-group" key={month}><div className="bar-pair"><i style={{height:`${total?Math.max(total/max*100,3):0}%`}} data-value={total}/><i style={{height:`${done?Math.max(done/max*100,3):0}%`}} data-value={done}/></div><span>{month}</span></div>)}</div></div><div className="chart-legend"><span><i/>Jumlah Pemohon</span><span><i/>Pelayanan Selesai</span></div></div>}

function PageContent({page,data,query,setQuery,applicants,setApplicants,visits,setVisits,disabilities,setDisabilities,elderly,setElderly,openModal,exportCsv,notify}:{page:Page;data:Applicant[];query:string;setQuery:(v:string)=>void;applicants:Applicant[];setApplicants:React.Dispatch<React.SetStateAction<Applicant[]>>;visits:Visit[];setVisits:React.Dispatch<React.SetStateAction<Visit[]>>;disabilities:DisabilityPerson[];setDisabilities:React.Dispatch<React.SetStateAction<DisabilityPerson[]>>;elderly:ElderlyPerson[];setElderly:React.Dispatch<React.SetStateAction<ElderlyPerson[]>>;openModal:()=>void;exportCsv:()=>void;notify:(v:string)=>void}){
  if(page==='kunjungan')return <VisitForm setVisits={setVisits} notify={notify}/>
  if(page==='verifikasi')return <VisitVerification visits={visits} setVisits={setVisits} notify={notify}/>
  if(page==='tugas')return <VisitTasks visits={visits} setVisits={setVisits} notify={notify}/>
  if(page==='disabilitas')return <DisabilityData data={disabilities} setData={setDisabilities} notify={notify}/>
  if(page==='lansia')return <ElderlyData data={elderly} setData={setElderly} notify={notify}/>
  const titles:Record<Page,[string,string]>={dashboard:['',''],kunjungan:['',''],verifikasi:['',''],tugas:['',''],disabilitas:['',''],lansia:['',''],pemohon:['Data Pemohon','Kelola seluruh permohonan pelayanan IKD.'],proses:['Dalam Proses','Pantau permohonan yang sedang ditangani.'],hasil:['Hasil Pelayanan','Daftar pelayanan IKD yang telah selesai.'],kepuasan:['',''],laporan:['','']}
  if(page==='kepuasan')return <Satisfaction/>;if(page==='laporan')return <Report applicants={applicants} exportCsv={exportCsv}/>
  const updateStatus=async(id:number,status:Status)=>{const response=await fetch(`/api/applicants/${id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({status})});const result=await response.json();if(!response.ok){notify(result.error||'Status gagal diperbarui.');return}setApplicants(items=>items.map(item=>item.id===id?{...item,status}:item));notify('Status pelayanan berhasil diperbarui.');setTimeout(()=>notify(''),3500)}
  return <div className="content inner-page"><div className="page-heading"><div><span>PELAYANAN IKD</span><h1>{titles[page][0]}</h1><p>{titles[page][1]}</p></div><button className="button primary" onClick={openModal}><Icon name="plus"/>Registrasi Pemohon</button></div><section className="card table-card"><div className="table-tools"><label className="search"><Icon name="search"/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Cari nama, NIK, kelurahan, atau layanan..."/></label><span>{data.length} data ditemukan</span></div><ApplicantTable data={data} updateStatus={updateStatus}/>{!data.length&&<div className="empty"><Icon name="search" size={32}/><strong>Data tidak ditemukan</strong><span>Coba kata pencarian lain.</span></div>}</section></div>
}

function DisabilityData({data,setData,notify}:{data:DisabilityPerson[];setData:React.Dispatch<React.SetStateAction<DisabilityPerson[]>>;notify:(v:string)=>void}){
  const [query,setQuery]=useState('')
  const [fileName,setFileName]=useState('')
  const [invalidNik,setInvalidNik]=useState(0)
  const filtered=data.filter(person=>`${person.name} ${person.nikMasked} ${person.address} ${person.disability}`.toLowerCase().includes(query.toLowerCase()))
  const normalize=(value:unknown)=>String(value??'').trim().toLowerCase()
  const displayDate=(value:unknown)=>value instanceof Date?value.toISOString().slice(0,10):String(value??'').trim()
  async function loadData(){const response=await fetch('/api/disabilities');if(!response.ok)throw new Error('Data disabilitas gagal dimuat.');const result=await response.json();setData(result.records);setInvalidNik(result.records.filter((record:DisabilityPerson)=>record.nikMasked==='NIK perlu diperiksa').length)}
  useEffect(()=>{let active=true;fetch('/api/disabilities').then(response=>{if(!response.ok)throw new Error('Data disabilitas gagal dimuat.');return response.json()}).then(result=>{if(active){setData(result.records);setInvalidNik(result.records.filter((record:DisabilityPerson)=>record.nikMasked==='NIK perlu diperiksa').length)}}).catch(problem=>notify(problem instanceof Error?problem.message:'Data disabilitas gagal dimuat.'));return()=>{active=false}},[notify,setData])
  async function upload(file?:File){
    if(!file)return
    if(!file.name.toLowerCase().endsWith('.xlsx')){notify('File wajib berformat .xlsx.');return}
    if(file.size>5*1024*1024){notify('Ukuran file maksimal 5 MB.');return}
    try{
      const sheets=await readXlsxFile(file)
      const rows=sheets.find(sheet=>sheet.sheet.toUpperCase()==='SAGULUNG')?.data??sheets[0]?.data??[]
      const headerIndex=rows.findIndex(row=>row.some(cell=>normalize(cell)==='nama')&&row.some(cell=>normalize(cell)==='nik')&&row.some(cell=>normalize(cell)==='ragam disabilitas'))
      if(headerIndex<0)throw new Error('Header Nama, NIK, dan Ragam Disabilitas tidak ditemukan.')
      const headers=rows[headerIndex].map(normalize)
      const column=(name:string)=>headers.indexOf(name)
      const required=['nama','nik','tempat lahir','tgl lahir','jenis kelamin','alamat','ragam disabilitas']
      if(required.some(name=>column(name)<0))throw new Error('Kolom Excel tidak sesuai format data disabilitas.')
      let badNik=0
      const imported:DisabilityImport[]=rows.slice(headerIndex+1).filter(row=>String(row[column('nama')]??'').trim()).map(row=>{
        const nik=String(row[column('nik')]??'').replace(/\.0$/,'').trim()
        if(!/^\d{16}$/.test(nik))badNik++
        return {name:String(row[column('nama')]??'').trim(),nik,birthPlace:String(row[column('tempat lahir')]??'').trim(),birthDate:displayDate(row[column('tgl lahir')]),gender:String(row[column('jenis kelamin')]??'').trim(),address:String(row[column('alamat')]??'').trim(),disability:String(row[column('ragam disabilitas')]??'').trim()}
      })
      if(!imported.length)throw new Error('Tidak ada baris data yang dapat diimpor.')
      const response=await fetch('/api/disabilities/import',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({records:imported})})
      const result=await response.json()
      if(!response.ok)throw new Error(result.error||'Data disabilitas gagal disimpan.')
      await loadData();setFileName(file.name);setInvalidNik(badNik);notify(`${imported.length} data disabilitas berhasil disimpan.`);setTimeout(()=>notify(''),3500)
    }catch(error){notify(error instanceof Error?error.message:'File Excel gagal dibaca.')}
  }
  return <div className="content inner-page"><div className="page-heading"><div><span>DATA PENDUKUNG PELAYANAN</span><h1>Data Penyandang Disabilitas</h1><p>Impor data Excel untuk mendukung layanan kunjungan rumah dan IKD.</p></div><label className="button primary upload-button"><Icon name="upload"/>Unggah Excel<input type="file" accept=".xlsx" onChange={event=>{void upload(event.target.files?.[0]);event.target.value=''}}/></label></div>
    {data.length>0&&<section className="import-summary"><div className="card"><span>Total data</span><strong>{data.length}</strong></div><div className="card"><span>File aktif</span><strong>{fileName}</strong></div><div className="card"><span>NIK perlu diperiksa</span><strong>{invalidNik}</strong></div></section>}
    <section className="card table-card disability-table"><div className="table-tools"><label className="search"><Icon name="search"/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Cari nama, alamat, atau ragam disabilitas..."/></label><span>{filtered.length} data ditemukan</span></div>
      {filtered.length?<div className="table-scroll"><table><thead><tr><th>Nama / NIK</th><th>Tempat, Tanggal Lahir</th><th>Jenis Kelamin</th><th>Alamat</th><th>Ragam Disabilitas</th></tr></thead><tbody>{filtered.map(person=><tr key={person.id}><td><strong>{person.name}</strong><small>{person.nikMasked}</small></td><td>{person.birthPlace}<small>{person.birthDate||'Tanggal tidak tersedia'}</small></td><td>{person.gender}</td><td>{person.address||'Alamat tidak tersedia'}</td><td><span className="disability-tag">{person.disability||'Belum diisi'}</span></td></tr>)}</tbody></table></div>:<div className="empty"><Icon name="users" size={34}/><strong>Belum ada data disabilitas</strong><span>Unggah file Excel dengan format data Kecamatan Sagulung.</span></div>}
    </section></div>
}

function ElderlyData({data,setData,notify}:{data:ElderlyPerson[];setData:React.Dispatch<React.SetStateAction<ElderlyPerson[]>>;notify:(v:string)=>void}){
  const [query,setQuery]=useState('')
  const [fileName,setFileName]=useState('')
  const filtered=data.filter(person=>`${person.name} ${person.nikMasked} ${person.address} ${person.gender} ${person.healthNotes}`.toLowerCase().includes(query.toLowerCase()))
  const normalize=(value:unknown)=>String(value??'').trim().toLowerCase()
  const normalizeDate=(value:unknown)=>{
    if(value instanceof Date)return value.toISOString().slice(0,10)
    const text=String(value??'').trim()
    if(/^\d{4}-\d{2}-\d{2}/.test(text))return text.slice(0,10)
    const match=text.match(/^(\d{1,2})-+(\d{1,2})-(\d{4})$/)
    return match?`${match[3]}-${match[2].padStart(2,'0')}-${match[1].padStart(2,'0')}`:text
  }
  async function loadData(){const response=await fetch('/api/elderly');if(!response.ok)throw new Error('Data lansia gagal dimuat.');setData((await response.json()).records)}
  async function upload(file?:File){
    if(!file)return
    if(!file.name.toLowerCase().endsWith('.xlsx')){notify('File wajib berformat .xlsx.');return}
    if(file.size>5*1024*1024){notify('Ukuran file maksimal 5 MB.');return}
    try{
      const sheets=await readXlsxFile(file)
      const rows=sheets.find(sheet=>sheet.sheet.toLowerCase().includes('lansia'))?.data??sheets[0]?.data??[]
      const required=['nama lengkap','nomor nik','alamat lengkap','tanggal lahir','umur','jenis kelamin','no hp','catatan kesehatan']
      const headerIndex=rows.findIndex(row=>required.slice(0,6).every(header=>row.some(cell=>normalize(cell)===header)))
      if(headerIndex<0)throw new Error('Header data lansia tidak ditemukan.')
      const headers=rows[headerIndex].map(normalize)
      const column=(name:string)=>headers.indexOf(name)
      if(required.some(name=>column(name)<0))throw new Error('Kolom Excel tidak sesuai format data lansia.')
      const imported:ElderlyImport[]=rows.slice(headerIndex+1).filter(row=>String(row[column('nama lengkap')]??'').trim()).map(row=>({
        name:String(row[column('nama lengkap')]??'').trim(),
        nik:String(row[column('nomor nik')]??'').replace(/\.0$/,'').trim(),
        address:String(row[column('alamat lengkap')]??'').trim(),
        birthDate:normalizeDate(row[column('tanggal lahir')]),
        age:Number.parseInt(String(row[column('umur')]??''),10)||null,
        gender:String(row[column('jenis kelamin')]??'').trim(),
        phone:String(row[column('no hp')]??'').replace(/\D/g,''),
        healthNotes:String(row[column('catatan kesehatan')]??'').trim(),
      }))
      if(!imported.length)throw new Error('Tidak ada data lansia yang dapat diimpor.')
      const response=await fetch('/api/elderly/import',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({records:imported})})
      const result=await response.json()
      if(!response.ok)throw new Error(result.error||'Data lansia gagal disimpan.')
      await loadData();setFileName(file.name);notify(`${result.imported} data lansia berhasil disimpan.`);setTimeout(()=>notify(''),3500)
    }catch(problem){notify(problem instanceof Error?problem.message:'File lansia gagal dibaca.')}
  }
  const missingPhone=data.filter(person=>person.phoneMasked==='Tidak tersedia').length
  const healthNotes=data.filter(person=>person.healthNotes).length
  return <div className="content inner-page"><div className="page-heading"><div><span>DATA PENDUKUNG PELAYANAN</span><h1>Data Lansia</h1><p>Data warga lanjut usia untuk prioritas layanan IKD dan kunjungan rumah.</p></div><label className="button primary upload-button"><Icon name="upload"/>Unggah Excel Lansia<input type="file" accept=".xlsx" onChange={event=>{void upload(event.target.files?.[0]);event.target.value=''}}/></label></div>
    {data.length>0&&<section className="import-summary elderly-summary"><div className="card"><span>Total lansia</span><strong>{data.length}</strong></div><div className="card"><span>Nomor HP kosong</span><strong>{missingPhone}</strong></div><div className="card"><span>Catatan kesehatan</span><strong>{healthNotes}</strong></div>{fileName&&<div className="card"><span>File terakhir</span><strong>{fileName}</strong></div>}</section>}
    <section className="card table-card disability-table"><div className="table-tools"><label className="search"><Icon name="search"/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Cari nama, alamat, atau jenis kelamin..."/></label><span>{filtered.length} data ditemukan</span></div>
      {filtered.length?<div className="table-scroll"><table><thead><tr><th>Nama / NIK</th><th>Tanggal Lahir / Umur</th><th>Jenis Kelamin</th><th>Alamat</th><th>Nomor HP</th><th>Catatan Kesehatan</th></tr></thead><tbody>{filtered.map(person=><tr key={person.id}><td><strong>{person.name}</strong><small>{person.nikMasked}</small></td><td>{person.birthDate||'Tidak tersedia'}<small>{person.age===null?'Umur belum diisi':`${person.age} tahun`}</small></td><td>{person.gender}</td><td>{person.address||'Alamat tidak tersedia'}</td><td>{person.phoneMasked}</td><td>{person.healthNotes||'-'}</td></tr>)}</tbody></table></div>:<div className="empty"><Icon name="heart" size={34}/><strong>Belum ada data lansia</strong><span>Unggah file Excel Data Lansia Sei Binti.</span></div>}
    </section></div>
}
function ApplicantTable({data,updateStatus}:{data:Applicant[];updateStatus?:(id:number,status:Status)=>void}){return <div className="table-scroll"><table><thead><tr><th>Pemohon</th><th>Kelurahan</th><th>Layanan</th><th>Tanggal</th><th>Status</th>{updateStatus&&<th>Aksi</th>}</tr></thead><tbody>{data.map(a=><tr key={a.id}><td><strong>{a.name}</strong><small>{a.nikMasked}</small></td><td>{a.village}</td><td>{a.service}</td><td>{niceDate(a.date)}</td><td><span className={`badge ${a.status.toLowerCase().replace(' ','-')}`}>{a.status}</span></td>{updateStatus&&<td><select className="status-select" value={a.status} onChange={e=>updateStatus(a.id,e.target.value as Status)} aria-label={`Ubah status ${a.name}`}><option>Menunggu</option><option>Dalam Proses</option><option>Selesai</option></select></td>}</tr>)}</tbody></table></div>}

function VisitForm({setVisits,notify}:{setVisits:React.Dispatch<React.SetStateAction<Visit[]>>;notify:(v:string)=>void}){
  async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();const form=e.currentTarget,f=new FormData(form),nik=String(f.get('nik')),phone=String(f.get('phone')).replace(/\D/g,'');if(!/^\d{16}$/.test(nik)){notify('NIK wajib berisi 16 digit.');return}if(phone.length<10){notify('Nomor HP wajib diisi dengan benar.');return}const response=await fetch('/api/visits',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:f.get('name'),nik,age:Number(f.get('age')),category:f.get('category'),address:f.get('address'),village:f.get('village'),companion:f.get('companion'),phone,note:f.get('note')})});const result=await response.json();if(!response.ok){notify(result.error||'Permohonan kunjungan gagal dikirim.');return}setVisits(visits=>[result.record,...visits]);form.reset();notify('Permohonan kunjungan berhasil dikirim.');setTimeout(()=>notify(''),3500)}
  return <div className="content visit-page"><div className="visit-hero"><span>LAYANAN JEMPUT BOLA IKD</span><h1>Ajukan kunjungan petugas untuk aktivasi IKD</h1><p>Khusus warga lanjut usia, penyandang disabilitas, atau warga sakit menahun yang kesulitan datang ke kantor kecamatan.</p></div><form className="visit-form" onSubmit={submit}>
    <section className="card form-section"><div className="section-number">1</div><h2>Data warga</h2><div className="form-grid"><label>NIK<input name="nik" required inputMode="numeric" maxLength={16} placeholder="16 digit NIK"/></label><label>Nama lengkap<input name="name" required minLength={3}/></label><label>Usia<input name="age" type="number" required min={1} max={120}/></label><label>Kategori<select name="category"><option>Lanjut usia</option><option>Penyandang disabilitas</option><option>Sakit menahun</option></select></label><label className="wide">Catatan khusus<textarea name="note" placeholder="Contoh: perlu pendamping atau hanya bisa dikunjungi pagi hari"/></label></div></section>
    <section className="card form-section"><div className="section-number">2</div><h2>Lokasi rumah</h2><div className="form-grid"><label className="wide">Alamat lengkap<textarea name="address" required/></label><label>Kelurahan<select name="village"><option>Sagulung Kota</option><option>Sei Langkai</option><option>Sei Pelunggut</option><option>Sei Lekop</option><option>Sei Binti</option><option>Tembesi</option></select></label></div></section>
    <section className="card form-section"><div className="section-number">3</div><h2>Kontak pendamping</h2><div className="form-grid"><label>Nama pendamping<input name="companion" required/></label><label>Nomor HP / WhatsApp<input name="phone" required inputMode="tel" placeholder="08xxxxxxxxxx"/></label></div><p className="privacy"><Icon name="shield" size={18}/>Data dipakai hanya untuk penjadwalan pelayanan IKD.</p><button className="button primary submit-visit">Kirim Permohonan</button></section>
  </form></div>
}

function VisitVerification({visits,setVisits,notify}:{visits:Visit[];setVisits:React.Dispatch<React.SetStateAction<Visit[]>>;notify:(v:string)=>void}){
  const waiting=visits.filter(v=>v.status==='Menunggu Verifikasi')
  const update=async(visit:Visit,status:VisitStatus)=>{const response=await fetch(`/api/visits/${visit.id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({status,schedule:visit.schedule,officer:visit.officer})});const result=await response.json();if(!response.ok){notify(result.error||'Permohonan gagal diperbarui.');return}setVisits(items=>items.map(item=>item.id===visit.id?{...item,status}:item));notify(status==='Ditolak'?'Permohonan ditolak.':'Permohonan disetujui dan masuk penjadwalan.');setTimeout(()=>notify(''),3500)}
  return <div className="content inner-page"><div className="page-heading"><div><span>JEMPUT BOLA IKD</span><h1>Verifikasi Kunjungan</h1><p>Cek kelengkapan data sebelum permohonan diteruskan ke penjadwalan.</p></div><span className="count-pill">{waiting.length} menunggu</span></div><div className="visit-list">{waiting.map(v=><article className="card visit-card" key={v.id}><div className="visit-card-head"><div><h2>{v.name}</h2><span>{v.category} • {v.age} tahun</span></div><b>Menunggu Verifikasi</b></div><dl><div><dt>NIK</dt><dd>{v.nikMasked}</dd></div><div><dt>Alamat</dt><dd>{v.address}, Kel. {v.village}</dd></div><div><dt>Pendamping</dt><dd>{v.companion} • {v.phoneMasked}</dd></div>{v.note&&<div><dt>Catatan</dt><dd>{v.note}</dd></div>}</dl><div className="visit-actions"><button className="button secondary reject" onClick={()=>void update(v,'Ditolak')}>Tolak</button><button className="button primary" onClick={()=>void update(v,'Dijadwalkan')}>Setujui</button></div></article>)}{!waiting.length&&<div className="card empty"><Icon name="check" size={34}/><strong>Semua permohonan telah diverifikasi</strong><span>Tidak ada antrean verifikasi baru.</span></div>}</div></div>
}

function VisitTasks({visits,setVisits,notify}:{visits:Visit[];setVisits:React.Dispatch<React.SetStateAction<Visit[]>>;notify:(v:string)=>void}){
  const tasks=visits.filter(v=>v.status==='Dijadwalkan'||v.status==='Selesai')
  function update(id:number,field:'schedule'|'officer',value:string){setVisits(v=>v.map(x=>x.id===id?{...x,[field]:value}:x))}
  async function finish(v:Visit){if(!v.schedule||!v.officer){notify('Jadwal dan petugas wajib diisi.');return}const response=await fetch(`/api/visits/${v.id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({status:'Selesai',schedule:v.schedule,officer:v.officer})});const result=await response.json();if(!response.ok){notify(result.error||'Kunjungan gagal diperbarui.');return}setVisits(all=>all.map(item=>item.id===v.id?{...item,status:'Selesai'}:item));notify('Kunjungan ditandai selesai.');setTimeout(()=>notify(''),3500)}
  return <div className="content inner-page"><div className="page-heading"><div><span>OPERASIONAL LAPANGAN</span><h1>Tugas Kunjungan</h1><p>Atur jadwal, petugas, dan penyelesaian kunjungan rumah.</p></div></div><div className="visit-list">{tasks.map(v=><article className={`card visit-card ${v.status==='Selesai'?'completed':''}`} key={v.id}><div className="visit-card-head"><div><h2>{v.name}</h2><span>{v.address}, Kel. {v.village}</span></div><b>{v.status}</b></div><div className="task-fields"><label>Jadwal kunjungan<input type="datetime-local" value={v.schedule} disabled={v.status==='Selesai'} onChange={e=>update(v.id,'schedule',e.target.value)}/></label><label>Petugas<select value={v.officer} disabled={v.status==='Selesai'} onChange={e=>update(v.id,'officer',e.target.value)}><option value="">Pilih petugas</option><option>Tim IKD 1</option><option>Tim IKD 2</option><option>Operator Kelurahan</option></select></label></div>{v.status!=='Selesai'&&<div className="visit-actions"><button className="button primary" onClick={()=>finish(v)}>Tandai Selesai</button></div>}</article>)}{!tasks.length&&<div className="card empty"><Icon name="clock" size={34}/><strong>Belum ada tugas kunjungan</strong><span>Permohonan yang disetujui akan muncul di sini.</span></div>}</div></div>
}
function Satisfaction(){return <div className="content inner-page"><div className="page-heading"><div><span>SURVEI LAYANAN</span><h1>Kepuasan Masyarakat</h1><p>Ringkasan penilaian masyarakat terhadap pelayanan.</p></div></div><section className="satisfaction-grid"><div className="card score"><span>INDEKS KEPUASAN</span><strong>-</strong><b>Belum ada penilaian</b><p>Belum ada respons survei yang masuk.</p></div><div className="card survey"><CardTitle eyebrow="DISTRIBUSI JAWABAN" title="Hasil Survei"/><div className="empty"><Icon name="heart" size={34}/><strong>Belum ada respons survei</strong><span>Hasil akan tampil setelah penilaian masyarakat tersedia.</span></div></div></section></div>}
function Report({applicants,exportCsv}:{applicants:Applicant[];exportCsv:()=>void}){const [now]=useState(()=>new Date()),current=applicants.filter(item=>item.date.startsWith(`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`)),done=current.filter(item=>item.status==='Selesai').length,process=current.filter(item=>item.status==='Dalam Proses').length,month=new Intl.DateTimeFormat('id-ID',{month:'long',year:'numeric'}).format(now);return <div className="content inner-page"><div className="page-heading"><div><span>REKAPITULASI</span><h1>Laporan Pelayanan</h1><p>Rekap kinerja pelayanan IKD Kecamatan Sagulung.</p></div><button className="button primary" onClick={exportCsv}><Icon name="download"/>Unduh CSV</button></div><section className="dashboard-grid report-grid"><div className="card chart-card"><CardTitle eyebrow="6 BULAN TERAKHIR" title="Tren Pelayanan"/><p className="chart-caption">Perbandingan jumlah pemohon dan pelayanan selesai per bulan</p><BarChart applicants={applicants} now={now}/></div><div className="card report-summary"><CardTitle eyebrow="RINGKASAN DATA" title={month}/><dl><div><dt>Total Pemohon</dt><dd>{current.length}</dd></div><div><dt>Pelayanan Selesai</dt><dd>{done}</dd></div><div><dt>Dalam Proses</dt><dd>{process}</dd></div><div><dt>Menunggu</dt><dd>{current.length-done-process}</dd></div></dl><p><Icon name="check" size={18}/>Berkas laporan siap diunduh.</p></div></section></div>}
