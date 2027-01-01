export const NO_RELEVANCE_ASSESSMENT = "No relevance assessment yet";
export const NO_RELEVANCE_ASSESSMENT_FINAL =
	"No relevance assessment was made, and none will be";
export const CONFIDENCE = "Confidence";
export const ETHER_SYMBOL = "ETH";
export const WEI_SYMBOL = "wei";
export const UTILITY_TOKEN_DECIMALS = 18;
const BLOCKS = "blocks";
export const CONFIDENCE_UNIT = `${ETHER_SYMBOL}·${BLOCKS}`;
export const CONFIDENCE_BASE_UNIT = `${WEI_SYMBOL}·${BLOCKS}`;
export const ABSENCE_IS_NOT_ACCURACY =
	"The absence of a challenge is not evidence that the claim is true.";
export const WHAT_CONFIDENCE_MEASURES =
	"measures exposure to challenge, not accuracy";
export const CONFIDENCE_DISCLAIMER = `Confidence is accumulated bond-time: the author's bond multiplied by the blocks the claim spent Live, as the contracts count them. On Arbitrum they count Ethereum's slower blocks. It ${WHAT_CONFIDENCE_MEASURES}. ${ABSENCE_IS_NOT_ACCURACY}`;
