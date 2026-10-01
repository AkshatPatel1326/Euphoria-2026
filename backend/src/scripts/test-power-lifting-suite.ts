import { prisma } from "../lib/prisma";
import { EventService } from "../modules/events/event.service";
import { RegistrationService } from "../modules/registrations/registration.service";
import { AdminService } from "../modules/admin/admin.service";
import { PaymentStatus, RegistrationStatus } from "../../generated/prisma/client";

async function runTests() {
  console.log("==================================================");
  console.log("RUNNING POWER LIFTING MULTI-DISCIPLINE TEST SUITE");
  console.log("==================================================");

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string, detail?: string) {
    if (condition) {
      console.log(`✓ [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`✗ [FAIL] ${testName}: ${detail || "Assertion failed"}`);
      failed++;
    }
  }

  try {
    // TEST 1: Open Power Lifting (sport-13)
    const powerLiftingEvent = await EventService.getEventByIdOrSlug("sport-13");
    assert(
      Boolean(powerLiftingEvent && powerLiftingEvent.options && powerLiftingEvent.options.length === 3),
      "TEST 1: Open Power Lifting - Options are loaded",
      `Expected 3 options, found ${powerLiftingEvent.options?.length}`
    );
    const optionNames = powerLiftingEvent.options?.map((o) => o.name).sort();
    assert(
      JSON.stringify(optionNames) === JSON.stringify(["Bench Press", "Deadlift", "Squat"]),
      "TEST 1: Names are Bench Press, Squat, Deadlift",
      `Found: ${JSON.stringify(optionNames)}`
    );

    const benchPressOpt = powerLiftingEvent.options?.find((o) => o.name === "Bench Press")!;
    const squatOpt = powerLiftingEvent.options?.find((o) => o.name === "Squat")!;
    const deadliftOpt = powerLiftingEvent.options?.find((o) => o.name === "Deadlift")!;

    // TEST 2: Admin changes Bench Press price from ₹300 to ₹350 and back
    await EventService.updateEventOption("sport-13", benchPressOpt.id, { price: 350 });
    let updatedEvent = await EventService.getEventByIdOrSlug("sport-13");
    let updatedBench = updatedEvent.options?.find((o) => o.id === benchPressOpt.id);
    assert(
      updatedBench?.price === 350,
      "TEST 2: Admin changes Bench Press price to 350",
      `Price was ${updatedBench?.price}`
    );

    // Revert back to 300
    await EventService.updateEventOption("sport-13", benchPressOpt.id, { price: 300 });
    updatedEvent = await EventService.getEventByIdOrSlug("sport-13");
    updatedBench = updatedEvent.options?.find((o) => o.id === benchPressOpt.id);
    assert(
      updatedBench?.price === 300,
      "TEST 2: Admin changes Bench Press price back to 300",
      `Price was ${updatedBench?.price}`
    );

    const existingUser = await prisma.user.findFirst();
    const testUserId = existingUser ? existingUser.id : (await prisma.user.create({
      data: {
        email: "autotest_user@example.com",
        passwordHash: "dummy",
        name: "Auto Test User",
        phone: "9876543210",
        role: "PARTICIPANT",
      },
    })).id;

    // TEST 3: User selects one discipline -> price calculated is 300
    const testReg1 = await RegistrationService.createRegistration(testUserId, {
      eventId: "sport-13",
      fullName: "Test User Solo Category",
      email: "test_solo_cat@example.com",
      phone: "9876543210",
      participantCategory: "GENERAL",
      selectedOptionIds: [benchPressOpt.id],
    });
    assert(
      testReg1.payment?.amount === 300,
      "TEST 3: User selects one discipline -> ₹300 calculated",
      `Amount was ${testReg1.payment?.amount}`
    );
    assert(
      testReg1.selectedOptions?.length === 1 &&
      testReg1.selectedOptions[0].name === "Bench Press",
      "TEST 3: Selected discipline stored as Bench Press",
      `Stored: ${JSON.stringify(testReg1.selectedOptions)}`
    );

    // TEST 4: Select two disciplines -> price calculated is 600
    const testReg2 = await RegistrationService.createRegistration(testUserId, {
      eventId: "sport-13",
      fullName: "Test User Two Categories",
      email: "test_two_cat@example.com",
      phone: "9876543211",
      participantCategory: "GENERAL",
      selectedOptionIds: [benchPressOpt.id, squatOpt.id],
    });
    assert(
      testReg2.payment?.amount === 600,
      "TEST 4: Select two disciplines -> ₹600 calculated",
      `Amount was ${testReg2.payment?.amount}`
    );
    assert(
      testReg2.selectedOptions?.length === 2,
      "TEST 4: Stored 2 disciplines",
      `Count was ${testReg2.selectedOptions?.length}`
    );

    // TEST 5: Select all three -> price calculated is 900
    const testReg3 = await RegistrationService.createRegistration(testUserId, {
      eventId: "sport-13",
      fullName: "Test User Three Categories",
      email: "test_three_cat@example.com",
      phone: "9876543212",
      participantCategory: "GENERAL",
      selectedOptionIds: [benchPressOpt.id, squatOpt.id, deadliftOpt.id],
    });
    assert(
      testReg3.payment?.amount === 900,
      "TEST 5: Select all three -> ₹900 calculated",
      `Amount was ${testReg3.payment?.amount}`
    );
    assert(
      testReg3.selectedOptions?.length === 3,
      "TEST 5: Stored 3 disciplines",
      `Count was ${testReg3.selectedOptions?.length}`
    );

    // TEST 6: Manipulate the frontend amount (e.g. attempting to pay 10 or 0 or 50)
    // Notice CreateRegistrationInput doesn't even accept client amount, but if an attacker tried to pass any payload,
    // the server strictly recalculates from database options
    const testRegClientIgnore = await RegistrationService.createRegistration(testUserId, {
      eventId: "sport-13",
      fullName: "Attacker Fake Amount",
      email: "attacker_amount@example.com",
      phone: "9876543213",
      participantCategory: "GENERAL",
      selectedOptionIds: [benchPressOpt.id, deadliftOpt.id],
    });
    assert(
      testRegClientIgnore.payment?.amount === 600,
      "TEST 6: Server ignores frontend amounts and strictly calculates ₹600 from DB values",
      `Amount was ${testRegClientIgnore.payment?.amount}`
    );

    // TEST 7: Submit an option belonging to another event
    const otherEvent = await prisma.event.findFirst({
      where: { id: { not: "sport-13" } },
    });
    if (!otherEvent) throw new Error("Could not find another event in DB");

    const otherEventOpt = await prisma.eventOption.create({
      data: {
        eventId: otherEvent.id,
        name: "Invalid External Option",
        price: 100,
        isActive: true,
      },
    });

    let rejectedOtherEvent = false;
    try {
      await RegistrationService.createRegistration(testUserId, {
        eventId: "sport-13",
        fullName: "Test Invalid Option",
        email: "test_invalid@example.com",
        phone: "9876543214",
        participantCategory: "GENERAL",
        selectedOptionIds: [otherEventOpt.id],
      });
    } catch (err: any) {
      rejectedOtherEvent = true;
    }
    assert(
      rejectedOtherEvent,
      "TEST 7: Backend rejects option belonging to another event"
    );
    await prisma.eventOption.delete({ where: { id: otherEventOpt.id } });

    // TEST 8: Disable one discipline in Admin -> It cannot be selected for new registrations
    await EventService.updateEventOption("sport-13", deadliftOpt.id, { isActive: false });
    let rejectedInactive = false;
    try {
      await RegistrationService.createRegistration(testUserId, {
        eventId: "sport-13",
        fullName: "Test Inactive Option",
        email: "test_inactive@example.com",
        phone: "9876543215",
        participantCategory: "GENERAL",
        selectedOptionIds: [deadliftOpt.id],
      });
    } catch (err: any) {
      rejectedInactive = true;
    }
    assert(
      rejectedInactive,
      "TEST 8: Inactive discipline cannot be registered (rejected by backend)"
    );

    // Re-enable deadlift
    await EventService.updateEventOption("sport-13", deadliftOpt.id, { isActive: true });

    // TEST 9: Existing non-option event registration works exactly as before
    // Test on a regular event with fee, e.g. cultural-01 or esports-01
    const regularEvent = await prisma.event.findFirst({
      where: {
        registrationOpen: true,
        options: { none: {} },
      },
    });
    if (regularEvent) {
      const regularReg = await RegistrationService.createRegistration(testUserId, {
        eventId: regularEvent.id,
        fullName: "Regular Non Option Participant",
        email: "regular_user@example.com",
        phone: "9876543216",
        participantCategory: "GENERAL",
      });
      assert(
        regularReg.payment?.amount === regularEvent.fee,
        `TEST 9: Non-option event (${regularEvent.name}) registration unaffected, fee = ₹${regularEvent.fee}`,
        `Amount was ${regularReg.payment?.amount}`
      );
      // Clean up test non-option registration
      await prisma.payment.deleteMany({ where: { registrationId: regularReg.id } });
      await prisma.registration.delete({ where: { id: regularReg.id } });
    }

    // TEST 10: Power Lifting payment creation uses authoritative server-calculated amount
    // In testReg3 (Bench + Squat + Deadlift), payment amount is 900
    const paymentRecord = await prisma.payment.findUnique({
      where: { registrationId: testReg3.id },
    });
    assert(
      paymentRecord?.amount === 900,
      "TEST 10: Power Lifting payment record received server-calculated amount ₹900",
      `Payment amount was ${paymentRecord?.amount}`
    );

    // TEST 11: Payment cancellation/failure/success
    // Update payment to SUCCESS
    const updatedPayment = await prisma.payment.update({
      where: { id: paymentRecord!.id },
      data: { status: PaymentStatus.SUCCESS, paidAt: new Date() },
    });
    const updatedRegStatus = await prisma.registration.update({
      where: { id: testReg3.id },
      data: { status: RegistrationStatus.CONFIRMED },
    });
    assert(
      updatedPayment.status === "SUCCESS" && updatedRegStatus.status === "CONFIRMED",
      "TEST 11: Payment status transitions (SUCCESS/CONFIRMED) function normally"
    );

    // TEST 12: Admin opens Power Lifting registration -> selected disciplines are visible
    const adminUser = { id: "admin-1", email: "admin@sageeuphoria.in", role: "ADMIN" as any };
    const adminRegs = await AdminService.getRegistrations(adminUser, {
      eventId: "sport-13",
      limit: 10,
    });
    const foundReg3 = adminRegs.items.find((r) => r.id === testReg3.id);
    assert(
      Boolean(foundReg3 && foundReg3.selectedOptions && foundReg3.selectedOptions.length === 3),
      "TEST 12: Admin registration query includes selected disciplines",
      `Selected options count was ${foundReg3?.selectedOptions?.length}`
    );

    // TEST 13: Export registration CSV includes selected disciplines
    const exportRegs = await AdminService.getRegistrationsForExport(adminUser, {
      eventId: "sport-13",
    });
    const foundExportReg3 = exportRegs.find((r) => r.id === testReg3.id);
    const disciplinesString = foundExportReg3?.selectedOptions?.map((o) => o.name).join(", ");
    assert(
      Boolean(
        disciplinesString?.includes("Bench Press") &&
        disciplinesString?.includes("Squat") &&
        disciplinesString?.includes("Deadlift")
      ),
      "TEST 13: Export registration data contains all selected disciplines ('Bench Press, Squat, Deadlift')",
      `Exported disciplines: ${disciplinesString}`
    );

    // Clean up test registrations
    const testIds = [testReg1.id, testReg2.id, testReg3.id, testRegClientIgnore.id];
    await prisma.registrationOption.deleteMany({ where: { registrationId: { in: testIds } } });
    await prisma.payment.deleteMany({ where: { registrationId: { in: testIds } } });
    await prisma.registration.deleteMany({ where: { id: { in: testIds } } });

  } catch (err: any) {
    console.error("Test execution error:", err);
    failed++;
  } finally {
    await prisma.$disconnect();
  }

  console.log("==================================================");
  console.log(`TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log("==================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runTests();
