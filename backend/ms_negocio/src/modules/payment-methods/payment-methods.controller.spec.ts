import { PaymentMethodsController } from './payment-methods.controller';
import { PaymentMethodsService } from './payment-methods.service';

describe('PaymentMethodsController', () => {
  const service = { create: jest.fn(), findAll: jest.fn(), findOne: jest.fn(), update: jest.fn(), remove: jest.fn() };
  let controller: PaymentMethodsController;

  beforeEach(() => {
    jest.resetAllMocks();
    controller = new PaymentMethodsController(service as unknown as PaymentMethodsService);
  });

  it('delegates every operation to the service with the fan, the id and the caller token', async () => {
    const dto = { type: 'credit_card' } as never;
    service.create.mockResolvedValue({ id: 1 });
    await expect(controller.create(8, dto, 'Bearer t')).resolves.toEqual({ id: 1 });
    expect(service.create).toHaveBeenCalledWith(8, dto, 'Bearer t');

    service.findAll.mockResolvedValue([]);
    await controller.findAll(8, { status: 'active' } as never, 'Bearer t');
    expect(service.findAll).toHaveBeenCalledWith(8, { status: 'active' }, 'Bearer t');

    service.findOne.mockResolvedValue({ id: 1 });
    await controller.findOne(8, 1, 'Bearer t');
    expect(service.findOne).toHaveBeenCalledWith(8, 1, 'Bearer t');

    service.update.mockResolvedValue({ id: 1 });
    await controller.update(8, 1, { alias: 'x' }, 'Bearer t');
    expect(service.update).toHaveBeenCalledWith(8, 1, { alias: 'x' }, 'Bearer t');

    service.remove.mockResolvedValue({ message: 'ok' });
    await expect(controller.remove(8, 1, 'Bearer t')).resolves.toEqual({ message: 'ok' });
    expect(service.remove).toHaveBeenCalledWith(8, 1, 'Bearer t');
  });
});
