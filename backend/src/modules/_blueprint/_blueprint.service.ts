import * as repo from "./_blueprint.repo.js";


/**
 * SERVICE: Handles Business Rules.
 * It talks to the repo and handles errors/logic.
 */
export const createEntity = async () => {
    // Logic example: check for duplicates or validate permissions here
    // const newRecord = await repo.saveOne(data);

    // if (!newRecord) {
    //     throw new AppError(ERROR_CODES.INTERNAL_SERVER_ERROR, "Failed to create record");
    // }

    // return newRecord;
};

export const findAll = async () => {
    return await repo.getMany();
};