'use client'

import { useEffect, useState } from 'react'
import { LockSimpleIcon } from '@phosphor-icons/react'
import SectionCard from './Sectioncard'
import ColorPicker from './ColorPicker'
import { FormField, FormSelect, RequiredMark } from './FormFields'
import type { ProductBasicInfo } from './types'
import { colorKeysOf } from '@/utils/customer/filterOptions'
import {
	SKU_COLORS,
	SKU_NUMBER_PLACEHOLDER,
	draftSkuPrefix,
	isLegacySkuPrefix,
	previewItemCode,
	skuColorOf,
	skuNickname,
} from '@/utils/skuPrefix'

type Props = {
	value: ProductBasicInfo
	onChange: (value: ProductBasicInfo) => void
	/** หน้าแก้ไข: รหัสที่บันทึกไว้ — ล็อก แก้ไม่ได้ (ป้ายติดชุดจริงแล้ว) */
	originalSku?: string
}

const FRANCHISE_OPTIONS: { value: ProductBasicInfo['franchiseType']; label: string }[] = [
	{ value: 'anime', label: 'Anime' },
	{ value: 'manga', label: 'Manga' },
	{ value: 'game', label: 'Game' },
	{ value: 'movie_series', label: 'Movie / Series' },
	{ value: 'vtuber', label: 'VTuber' },
	{ value: 'original', label: 'Original' },
]

// ส่วนแรกของฟอร์ม "ชุดนี้คืออะไร": ชื่อ หมวด ตัวละคร เรื่อง สี แล้วปิดท้ายด้วยรหัสอ้างอิงที่เติมจากข้อมูลด้านบน
// (ตัวละครและสีอยู่ก่อนรหัส จึงกรอกจากบนลงล่างได้รอบเดียว ไม่ต้องย้อนกลับมาแก้รหัส)
//
// รหัสอ้างอิงชุด: ระบบออกให้เอง แอดมินไม่ต้องพิมพ์ — <หมวด>-<เลขรัน>-<สี> เช่น CP-0042-BLACK
//   ชุดใหม่: หมวดตามหมวดหมู่สินค้า · สีเติมจากสีแรกของชุด (เปลี่ยนได้จากรายการ) · เลขรันออกให้ตอนกดบันทึก
//   ชุดที่บันทึกแล้ว: รหัสล็อก (ป้ายติดชุดจริงแล้ว)
//   ชื่อย่อจากชื่อตัวละครแสดงคู่กัน ไม่ใช่ส่วนของรหัส
export default function GeneralInfoCard({ value, onChange, originalSku }: Props) {
	function set<K extends keyof ProductBasicInfo>(key: K, fieldValue: ProductBasicInfo[K]) {
		onChange({ ...value, [key]: fieldValue })
	}

	const sku = value.skuPrefix
	const locked = !!originalSku
	const color = skuColorOf(sku)
	// สีเติมจากสีแรกของชุดจนกว่าแอดมินจะเลือกเอง
	const [colorAuto, setColorAuto] = useState(() => !value.skuPrefix)
	const autoColor = (colorKeysOf(value.colorTags)[0] ?? '').toUpperCase()

	// ชุดใหม่: รหัสตามหมวด + สีเสมอ
	useEffect(() => {
		if (locked) return
		const next = draftSkuPrefix(value.costumeCategory, colorAuto ? autoColor : color)
		if (next !== value.skuPrefix) onChange({ ...value, skuPrefix: next })
	}, [locked, colorAuto, autoColor, color, value, onChange])

	const nickname = skuNickname(value.characterName)

	return (
		<SectionCard title="ข้อมูลชุด" subtitle="ชุดนี้คือตัวละครไหน ใช้แสดงในหน้าลูกค้า ค้นหา และตั้งรหัสอ้างอิงให้อัตโนมัติ">
			<div className="space-y-4">
				<FormField
					id="name"
					label="ชื่อชุด"
					placeholder="เช่น ชุดนักล่าอสูร"
					value={value.name}
					onChange={(event) => set('name', event.target.value)}
					required
				/>
				<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
					<FormSelect
						id="costumeCategory"
						label="หมวดหมู่สินค้า"
						value={value.costumeCategory}
						onChange={(e) => set('costumeCategory', e.target.value as ProductBasicInfo['costumeCategory'])}
						required
					>
						<option value="cosplay">Cosplay</option>
						<option value="fancy">Fancy</option>
						<option value="props_shoes">พร็อพ / รองเท้า</option>
					</FormSelect>
					<FormSelect
						id="franchiseType"
						label="ประเภทผลงาน"
						value={value.franchiseType}
						onChange={(e) => set('franchiseType', e.target.value as ProductBasicInfo['franchiseType'])}
					>
						<option value="">เลือกประเภทผลงาน</option>
						{FRANCHISE_OPTIONS.map((opt) => (
							<option key={opt.value} value={opt.value}>
								{opt.label}
							</option>
						))}
					</FormSelect>
					<FormField
						id="characterName"
						label="ชื่อตัวละคร"
						placeholder="เช่น Nezuko Kamado"
						value={value.characterName}
						onChange={(e) => set('characterName', e.target.value)}
					/>
					<FormField
						id="seriesName"
						label="ชื่อเรื่อง/ผลงานต้นฉบับ"
						placeholder="เช่น Kimetsu no Yaiba"
						value={value.seriesName}
						onChange={(e) => set('seriesName', e.target.value)}
					/>
					<FormSelect
						id="genderTag"
						label="เพศของตัวละคร"
						value={value.genderTag}
						onChange={(e) => set('genderTag', e.target.value as ProductBasicInfo['genderTag'])}
					>
						<option value="unisex">Unisex</option>
						<option value="male">Male</option>
						<option value="female">Female</option>
					</FormSelect>
				</div>
				<ColorPicker selected={colorKeysOf(value.colorTags)} onChange={(keys) => set('colorTags', keys)} />

				<fieldset className="border-t border-gray-100 pt-4">
					<legend className="sr-only">รหัสอ้างอิงชุด (SKU)</legend>
					<p aria-hidden className="text-sm font-medium text-gray-700">
						รหัสอ้างอิงชุด (SKU)
						<RequiredMark />
					</p>

					{locked ? (
						<div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-gray-300 bg-[#FAFAF9] px-4 py-3">
							<LockSimpleIcon size={16} className="text-[#6E6E6E]" aria-hidden />
							<span className="font-mono text-base font-semibold text-[#2E2E2E]">{sku}</span>
							{nickname && <span className="font-mono text-sm text-[#6E6E6E]">{nickname}</span>}
							<span className="text-xs text-[#6E6E6E]">
								{isLegacySkuPrefix(sku) || !/^(CP|FC|PS)-\d/.test(sku) ? 'รหัสรูปแบบเดิม · ' : ''}
								ล็อกไว้ เพราะป้ายติดชุดจริงแล้ว
							</span>
						</div>
					) : (
						<div className="mt-1.5 grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
							<div>
								<p className="mb-1.5 text-sm text-gray-700">รหัสที่ระบบจะออกให้</p>
								<div className="flex min-h-[46px] flex-wrap items-center gap-x-3 rounded-xl border border-gray-300 bg-[#FAFAF9] px-4 py-2">
									<span className="font-mono text-base font-semibold text-[#2E2E2E]">{sku}</span>
									{nickname && <span className="font-mono text-sm text-[#6E6E6E]">{nickname}</span>}
								</div>
							</div>
							<FormSelect
								id="skuColor"
								label="สีหลักของชุด"
								value={color}
								onChange={(event) => {
									setColorAuto(false)
									set('skuPrefix', draftSkuPrefix(value.costumeCategory, event.target.value))
								}}
								required
							>
								<option value="">เลือกสี</option>
								{SKU_COLORS.map((c) => (
									<option key={c.code} value={c.code}>
										{c.code} · {c.label}
									</option>
								))}
							</FormSelect>
						</div>
					)}

					{!locked && (
						<p className="mt-1.5 text-xs text-[#6E6E6E]">
							{SKU_NUMBER_PLACEHOLDER} คือเลขรันที่ระบบออกให้ตอนบันทึก · หมวดตามหมวดหมู่สินค้า
							{nickname ? ' · ชื่อย่อจากชื่อตัวละคร แสดงคู่กับรหัส' : ''} · ป้ายชุดจริงจะเป็น{' '}
							<span className="font-mono font-semibold text-[#2E2E2E]">{previewItemCode(sku)}</span>
						</p>
					)}
				</fieldset>
			</div>
		</SectionCard>
	)
}

