import { expect, it } from "vitest";
import { displayQuota } from "./accounting-display";
it("shows lease hours without rounding away residual quota",()=>{
 expect(displayQuota({amount:"7200000",unit:"milliseconds"})).toBe("2 h");
 expect(displayQuota({amount:"7200001",unit:"milliseconds"})).toBe("2 h 1 ms");
 expect(displayQuota({amount:"9223372036854775807",unit:"milliseconds"})).toBe("2562047788015 h 775807 ms");
 expect(displayQuota({amount:"9223372036854775807",unit:"tokens"})).toBe("9223372036854775807");
});
