'use client'

import { useEffect, useState } from 'react'
import { CheckCircleIcon, WarningCircleIcon } from '@phosphor-icons/react'
import SectionCard from './Sectioncard'
import { FormField, FormSelect } from './FormFields'
import type { ProductBasicInfo } from './types'
import { colorKeysOf } from '@/utils/customer/filterOptions'
import {
	SKU_COLORS,
	SKU_NAME_MAX,
	SKU_NAME_MIN,
	composeSkuPrefix,
	findSkuOwner,
	isLegacySkuPrefix,
	normalizeSkuName,
	previewItemCode,
	skuNameFromCharacter,
	splitSkuPrefix,
	suggestFreeSku,
	validateSkuPrefix,
} from '@/utils/skuPrefix'

type Props = {
	value: ProductBasicInfo
	onChange: (value: ProductBasicInfo) => void
	/** หน้าแก้ไข: id ของชุดนี้ (ไม่นับเป็นรหัสซ้ำกับตัวเอง) */
	productId?: string
	/** หน้าแก้ไข: รหัสที่บันทึกไว้ — รหัสรูปแบบเดิมใช้ต่อได้ถ้าไม่เปลี่ยน */
	originalSku?: string
}

type SkuCheck = { prefix: string; owner: { id: string; name: string } | null; suggestion: string | null }

// รหัสอ้างอิงชุด = <ชื่อย่อ ≤ 6 ตัว>-<สี> เช่น GANYU-BLUE → ป้ายชุดจริง GANYU-BLUE-M-01
// ชุดใหม่: ชื่อย่อเติมจากชื่อตัวละคร สีเติมจากสีแรกของชุด จนกว่าแอดมินจะแก้เอง · เช็กรหัสซ้ำกับชุดอื่นทันทีที่พิมพ์
export default function GeneralInfoCard({ value, onChange, productId, originalSku }: Props) {
	function set<K extends keyof ProductBasicInfo>(key: K, fieldValue: ProductBasicInfo[K]) {
		onChange({ ...value, [key]: fieldValue })
	}

	const sku = value.skuPrefix
	const { name, color } = splitSkuPrefix(sku)
	// ยังไม่เคยมีรหัส (ชุดใหม่) → เติมอัตโนมัติ · แก้ช่องไหนเองแล้ว ช่องนั้นหยุดเติม
	const [nameAuto, setNameAuto] = useState(() => !value.skuPrefix)
	const [colorAuto, setColorAuto] = useState(() => !value.skuPrefix)

	const autoName = skuNameFromCharacter(value.characterName)
	const autoColor = (colorKeysOf(value.colorTags)[0] ?? '').toUpperCase()

	useEffect(() => {
		if (!nameAuto && !colorAuto) return
		const next = composeSkuPrefix(nameAuto ? autoName : name, colorAuto ? autoColor : color)
		if (next !== value.skuPrefix) onChange({ ...value, skuPrefix: next })
	}, [nameAuto, colorAuto, autoName, autoColor, name, color, value, onChange])

	// รหัสรูปแบบเดิมที่ยังไม่ได้แก้ → แสดงเป็นรหัสเดิม พร้อมปุ่มเปลี่ยนเป็นรูปแบบใหม่
	const keepingLegacy = !!originalSku && sku === originalSku && isLegacySkuPrefix(sku)

	const formatError = sku && (name.length >= SKU_NAME_MIN || color) ? validateSkuPrefix(sku, originalSku) : null
	const checkable = !!sku && !formatError && sku !== originalSku

	// เช็กซ้ำหลังหยุดพิมพ์ 400ms · ผลที่ค้างจากรหัสก่อนหน้าไม่นับ (เทียบ prefix)
	const [check, setCheck] = useState<SkuCheck | null>(null)
	useEffect(() => {
		if (!checkable) return
		let cancelled = false
		const t = setTimeout(async () => {
			const owner = await findSkuOwner(sku, productId)
			const suggestion = owner ? await suggestFreeSku(name, color, productId) : null
			if (!cancelled) setCheck({ prefix: sku, owner, suggestion })
		}, 400)
		return () => {
			cancelled = true
			clearTimeout(t)
		}
	}, [checkable, sku, name, color, productId])
	const result = checkable && check?.prefix === sku ? check : null

	return (
		<SectionCard title="ข้อมูลทั่วไป" subtitle="ข้อมูลหลักของชุดที่แสดงในคลังสินค้า">
			<div className="space-y-4">
				<fieldset>
					<legend className="text-sm font-medium text-gray-700">รหัสอ้างอิงชุด (SKU)</legend>

					{keepingLegacy ? (
						<div className="mt-1.5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-300 bg-[#FAFAF9] px-4 py-3">
							<p className="text-sm text-[#2E2E2E]">
								<span className="font-mono font-semibold">{sku}</span>
								<span className="ml-2 text-xs text-[#6E6E6E]">รูปแบบเดิม ใช้ต่อได้</span>
							</p>
							<button
								type="button"
								onClick={() => {
									setNameAuto(false)
									setColorAuto(false)
									set('skuPrefix', composeSkuPrefix(normalizeSkuName(sku), autoColor))
								}}
								className="rounded-full border border-[#2E2E2E] bg-white px-3 py-1 text-xs font-semibold text-[#2E2E2E] hover:bg-[#F4F4F4]"
							>
								เปลี่ยนเป็นรูปแบบใหม่
							</button>
						</div>
					) : (
						<div className="mt-1.5 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3">
							<FormField
								id="skuName"
								label={`ชื่อย่อ (${SKU_NAME_MIN}–${SKU_NAME_MAX} ตัว A–Z, 0–9)`}
								placeholder="เช่น GANYU"
								value={name}
								// พิมพ์เล็กแปลงเป็นใหญ่ ตัดภาษาไทย/ขีด/ช่องว่าง ไม่เกิน 6 ตัว (รวมตอนวางข้อความ)
								onChange={(event) => {
									setNameAuto(false)
									set('skuPrefix', composeSkuPrefix(normalizeSkuName(event.target.value), color))
								}}
								hint={nameAuto && autoName ? 'เติมจากชื่อตัวละครให้อัตโนมัติ' : undefined}
								required
							/>
							<FormSelect
								id="skuColor"
								label="สีหลักของชุด"
								value={color}
								onChange={(event) => {
									setColorAuto(false)
									set('skuPrefix', composeSkuPrefix(name, event.target.value))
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

					<SkuStatus
						sku={sku}
						formatError={formatError}
						checkable={checkable}
						result={result}
						onUseSuggestion={(s) => {
							setNameAuto(false)
							setColorAuto(false)
							set('skuPrefix', s)
						}}
					/>
				</fieldset>

				<FormField
					id="name"
					label="ชื่อชุด"
					placeholder="เช่น ชุดนักล่าอสูร"
					value={value.name}
					onChange={(event) => set('name', event.target.value)}
					required
				/>
			</div>
		</SectionCard>
	)
}

// บรรทัดสถานะใต้รหัส: รูปแบบผิด → กำลังเช็ก → ซ้ำ (พร้อมรหัสที่ว่าง) → ใช้ได้ + ตัวอย่างป้าย
function SkuStatus({
	sku,
	formatError,
	checkable,
	result,
	onUseSuggestion,
}: {
	sku: string
	formatError: string | null
	checkable: boolean
	result: SkuCheck | null
	onUseSuggestion: (sku: string) => void
}) {
	const preview = <span className="font-mono font-semibold text-[#2E2E2E]">{previewItemCode(sku)}</span>

	if (formatError) {
		return (
			<p role="alert" className="mt-1.5 text-xs text-[#B42318]">
				{formatError}
			</p>
		)
	}
	if (result?.owner) {
		return (
			<div role="alert" className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#B42318]">
				<WarningCircleIcon size={14} weight="fill" className="flex-shrink-0" aria-hidden />
				<span>
					<span className="font-mono font-semibold">{sku}</span> ซ้ำกับชุด “{result.owner.name}”
				</span>
				{result.suggestion ? (
					<button
						type="button"
						onClick={() => onUseSuggestion(result.suggestion!)}
						className="rounded-full border border-[#2E2E2E] bg-white px-2.5 py-0.5 font-semibold text-[#2E2E2E] hover:bg-[#F4F4F4]"
					>
						ใช้ <span className="font-mono">{result.suggestion}</span> แทน
					</button>
				) : (
					<span>เปลี่ยนชื่อย่อเป็นชื่ออื่น</span>
				)}
			</div>
		)
	}
	return (
		<p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-[#6E6E6E]">
			{checkable && !result ? (
				<span>กำลังตรวจรหัสซ้ำ…</span>
			) : result ? (
				<span className="inline-flex items-center gap-1 font-semibold text-[#1B6B3A]">
					<CheckCircleIcon size={14} weight="fill" aria-hidden />
					ใช้รหัสนี้ได้
				</span>
			) : null}
			<span>ป้ายชุดจริงจะเป็น {preview}</span>
		</p>
	)
}
