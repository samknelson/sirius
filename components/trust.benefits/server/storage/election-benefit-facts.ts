import { eq, inArray } from "drizzle-orm";
import type { getClient } from "../../../../server/storage/transaction-context";
import { trustBenefits, optionsTrustBenefitType } from "../../shared/schema/trust/benefits-schema";

export async function readElectionBenefitFacts(
  ids: readonly string[],
  client: ReturnType<typeof getClient>,
) {
  if (ids.length === 0) return [];
  const rows = await client.select({
    id: trustBenefits.id,
    name: trustBenefits.name,
    benefitType: trustBenefits.benefitType,
    benefitTypeName: optionsTrustBenefitType.name,
    benefitTypeData: optionsTrustBenefitType.data,
  }).from(trustBenefits)
    .leftJoin(optionsTrustBenefitType, eq(trustBenefits.benefitType, optionsTrustBenefitType.id))
    .where(inArray(trustBenefits.id, [...ids]));
  return rows.map(({ benefitTypeData, ...row }) => ({
    ...row,
    benefitTypeOnlyOne: benefitTypeData !== null && typeof benefitTypeData === "object"
      && Reflect.get(benefitTypeData, "onlyOne") === true,
  }));
}
