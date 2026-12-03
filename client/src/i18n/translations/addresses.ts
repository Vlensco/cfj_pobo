import type { TranslationTable } from "../types";

/** Delivery address: the address book at checkout and its form. */
export const addresses: TranslationTable = {
  // Drawer step
  "Delivery address": ["Alamat pengiriman", "收货地址"],
  "Where should we send it?": ["Mau dikirim ke mana?", "要寄到哪里？"],
  "Add the address we should deliver to. It is saved to your account, so next time you can simply pick it again.": [
    "Isi alamat tujuan pengiriman. Alamat disimpan di akunmu, jadi pesanan berikutnya tinggal pilih lagi.",
    "请填写收货地址。地址会保存在你的账户中，下次下单直接选择即可。",
  ],
  "Ship to": ["Kirim ke", "寄送至"],
  Change: ["Ganti", "更改"],
  "Courier preference or sizing note": ["Preferensi kurir atau catatan ukuran", "快递偏好或尺码备注"],
  "Loading your addresses...": ["Memuat alamatmu...", "正在加载你的地址..."],
  "Delivery address required": ["Alamat pengiriman wajib diisi", "必须填写收货地址"],
  "Add the address we should deliver to before paying.": [
    "Isi alamat tujuan pengiriman dulu sebelum membayar.",
    "付款前请先填写收货地址。",
  ],
  "Add delivery address": ["Isi alamat pengiriman", "填写收货地址"],
  "Pinned location": ["Lokasi pin", "定位点"],

  // Form
  "Address saved.": ["Alamat tersimpan.", "地址已保存。"],
  "Your address could not be saved. Check the fields and try again.": [
    "Alamat belum bisa disimpan. Periksa isian lalu coba lagi.",
    "地址无法保存，请检查后重试。",
  ],
  "This device cannot share its location.": ["Perangkat ini tidak bisa membagikan lokasi.", "此设备无法共享位置。"],
  "Location pinned. Make sure it is where the parcel should go.": [
    "Lokasi tersimpan. Pastikan titiknya sesuai tempat paket dikirim.",
    "已标记位置，请确认这是包裹的收货位置。",
  ],
  "Your location could not be read. Allow location access, or type the address only.": [
    "Lokasi tidak terbaca. Izinkan akses lokasi, atau cukup ketik alamatnya saja.",
    "无法读取你的位置。请允许位置访问，或仅填写地址。",
  ],
  "Please complete the highlighted fields.": ["Lengkapi kolom yang ditandai merah.", "请填写标红的字段。"],
  "Recipient name *": ["Nama penerima *", "收件人姓名 *"],
  "Recipient WhatsApp / phone *": ["No. WhatsApp / HP penerima *", "收件人 WhatsApp / 电话 *"],
  "Province *": ["Provinsi *", "省份 *"],
  "Choose province": ["Pilih provinsi", "选择省份"],
  "State / province / region": ["Negara bagian / provinsi / wilayah", "州 / 省 / 地区"],
  "City / regency *": ["Kota / kabupaten *", "城市 / 县 *"],
  "City *": ["Kota *", "城市 *"],
  "e.g. Kota Bandung / Kab. Sleman": ["misal: Kota Bandung / Kab. Sleman", "如：Kota Bandung / Kab. Sleman"],
  "District (kecamatan) *": ["Kecamatan *", "区 (kecamatan) *"],
  "e.g. Coblong": ["misal: Coblong", "如：Coblong"],
  "Village (kelurahan / desa) *": ["Kelurahan / desa *", "村 / 街道 (kelurahan / desa) *"],
  "e.g. Dago": ["misal: Dago", "如：Dago"],
  "Postal code *": ["Kode pos *", "邮政编码 *"],
  "Full street address *": ["Alamat lengkap *", "详细地址 *"],
  "Street name, house / building number, RT/RW, block, floor or unit": [
    "Nama jalan, nomor rumah / gedung, RT/RW, blok, lantai atau unit",
    "街道名、门牌 / 楼号、RT/RW、街区、楼层或单元",
  ],
  "Landmark / note for the courier": ["Patokan / catatan untuk kurir", "地标 / 给快递员的备注"],
  "e.g. Green gate, next to the mosque": ["misal: Pagar hijau, sebelah masjid", "如：绿色大门，清真寺旁"],
  "Update pinned location": ["Perbarui pin lokasi", "更新定位点"],
  "Pin my current location": ["Pin lokasi saya sekarang", "标记我当前的位置"],
  "Check the pin on Google Maps": ["Cek pin di Google Maps", "在 Google 地图上查看"],
  "Remove pin": ["Hapus pin", "删除定位点"],
  "Optional: helps the courier find you. Only use it when you are at the delivery address.": [
    "Opsional: memudahkan kurir menemukan lokasimu. Pakai hanya saat kamu sedang berada di alamat tujuan.",
    "可选：帮助快递员找到你。请仅在你位于收货地址时使用。",
  ],
  "Address label": ["Label alamat", "地址标签"],
  "e.g. Home, Office": ["misal: Rumah, Kantor", "如：家、公司"],
  "Use as my default address": ["Jadikan alamat utama", "设为默认地址"],
  "Save address & ship here": ["Simpan alamat & kirim ke sini", "保存地址并寄到这里"],

  // Address book
  "Your addresses could not be loaded. Please try again.": [
    "Alamatmu belum bisa dimuat. Silakan coba lagi.",
    "无法加载你的地址，请重试。",
  ],
  "Choose where this order should be delivered.": ["Pilih alamat tujuan pesanan ini.", "选择此订单的收货地址。"],
  Default: ["Utama", "默认"],
  Edit: ["Ubah", "编辑"],
  "Remove this address?": ["Hapus alamat ini?", "删除此地址？"],
  "Add a new address": ["Tambah alamat baru", "添加新地址"],

  // Validation messages (shared/addresses.ts)
  "Enter the recipient's name.": ["Isi nama penerima.", "请填写收件人姓名。"],
  "Enter a valid phone number.": ["Isi nomor HP yang valid.", "请填写有效的电话号码。"],
  "Choose the country.": ["Pilih negara.", "请选择国家。"],
  "Enter the city or regency.": ["Isi kota atau kabupaten.", "请填写城市或县。"],
  "Enter the full street address: street, house number, RT/RW.": [
    "Isi alamat lengkap: jalan, nomor rumah, RT/RW.",
    "请填写详细地址：街道、门牌号、RT/RW。",
  ],
  "Choose the province.": ["Pilih provinsi.", "请选择省份。"],
  "Enter the district (kecamatan).": ["Isi kecamatan.", "请填写区 (kecamatan)。"],
  "Enter the village (kelurahan / desa).": ["Isi kelurahan / desa.", "请填写村 / 街道 (kelurahan / desa)。"],
  "Indonesian postal codes have 5 digits.": ["Kode pos Indonesia terdiri dari 5 angka.", "印尼邮政编码为 5 位数字。"],
  "Enter the postal code.": ["Isi kode pos.", "请填写邮政编码。"],
  "The pinned location is incomplete.": ["Pin lokasi tidak lengkap.", "定位点不完整。"],
  "The pinned location is invalid.": ["Pin lokasi tidak valid.", "定位点无效。"],
};
