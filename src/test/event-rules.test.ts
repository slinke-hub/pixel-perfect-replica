import {describe,it,expect} from 'vitest';
import {intakeSchema,remainingBudget,sampleConcepts} from '@/features/events/model';
describe('event requirements',()=>{
 it('accepts the four requested currencies',()=>{for(const c of ['SAR','USD','EUR','AED'])expect(intakeSchema.shape.currency.safeParse(c).success).toBe(true);expect(intakeSchema.shape.currency.safeParse('GBP').success).toBe(false);});
 it('accepts at most four custom colors',()=>{expect(intakeSchema.shape.palette.safeParse(['#123456','#654321','#FFFFFF','#000000']).success).toBe(true);expect(intakeSchema.shape.palette.safeParse(['#123456','#654321','#FFFFFF','#000000','#ABCDEF']).success).toBe(false);});
 it('subtracts checked decor costs from the remaining budget',()=>{expect(remainingBudget(5000,[{name:'Arch',category:'Backdrop',cost:650,method:'Rent/Buy'},{name:'Candles',category:'Lighting',cost:240,method:'DIY'}],{'0-0':true,'0-1':false},'0')).toBe(4350);});
 it('provides exactly three distinct sample concepts',()=>{expect(sampleConcepts).toHaveLength(3);expect(new Set(sampleConcepts.map(c=>c.name)).size).toBe(3);});
});
